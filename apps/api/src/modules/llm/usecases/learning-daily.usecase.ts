import { Injectable } from '@nestjs/common'
import type { Prisma } from '@prisma/client'
import {
  AccountRepository,
  AiAutomationRepository,
  AiLearningRunRepository,
  AiPersonaRepository,
  LlmLogPort,
  PostRepository,
  QueuePort,
} from '../ports'
import { LLMClientPort } from '../adapters'
import { clipToCharLimit } from '../learning-notes'
import { postEngagementRate } from '../../analytics/metrics'
import { msUntilNextMidnight } from '../audience-timing'
import { UseCaseError } from './llm-drafts.helper'

export interface LearningDailyInput {
  accountId: string
  userId?: string
}

export interface LearningDailyResult {
  success: true
  learningRunId: string
  postCount: number
}

export type LearningOutcome = LearningDailyResult | { skipped: string }

interface PostMetric {
  id: string
  text: string
  publishedAt: Date | null
  views: number
  likes: number
  replies: number
  reposts: number
  quotes: number
  engagement: number
}

/**
 * LearningDailyUseCase — learning loop (ADR-0009): post 7 hari + metrik (batch) → diagnosis
 * vs baseline → summarize + analyze (LLM via port) → persist AiLearningRun + append
 * learningNotes (cap 2000) + self-schedule besok. Menulis DB HANYA via ports.
 */
@Injectable()
export class LearningDailyUseCase {
  constructor(
    private readonly accountRepo: AccountRepository,
    private readonly automationRepo: AiAutomationRepository,
    private readonly personaRepo: AiPersonaRepository,
    private readonly postRepo: PostRepository,
    private readonly learningRunRepo: AiLearningRunRepository,
    private readonly llm: LLMClientPort,
    private readonly queue: QueuePort,
    private readonly llmLog: LlmLogPort,
  ) {}

  async execute(input: LearningDailyInput): Promise<LearningOutcome> {
    const { accountId } = input

    // Trusted path check (worker internal) / IDOR guard (bila dipanggil HTTP dgn userId)
    if (input.userId !== undefined && !(await this.accountRepo.findOwned(input.userId, accountId))) {
      throw new UseCaseError(404, 'Account not found')
    }

    // Self-schedule besok (parity worker): walau skip, learning tetap ter-chain.
    const automation = await this.automationRepo.findForAccount(accountId)
    const timezone = automation?.timezone ?? 'Asia/Jakarta'
    await this.queue
      .enqueueLearning({ accountId, timezone }, msUntilNextMidnight(timezone))
      .catch(() => undefined)

    const persona = await this.personaRepo.findActiveByAccount(accountId)

    const since = new Date()
    since.setDate(since.getDate() - 7)
    const withMetrics = await this.postRepo.findPublishedWithMetrics(accountId, since, 20)

    if (withMetrics.length === 0) return { skipped: 'no_posts' }

    // ── Diagnosis baseline-relative (parity worker) ──
    const sorted = [...withMetrics].sort((a, b) => b.views - a.views)
    const top = sorted.slice(0, 3)
    const bottom = sorted.slice(-3).reverse()
    const totalPosts = sorted.length

    const sumViews = sorted.reduce((s, p) => s + p.views, 0)
    const baselineViews = totalPosts > 0 ? Math.round(sumViews / totalPosts) : 0
    const baselineER =
      totalPosts > 0
        ? sorted.reduce((s, p) => s + postEngagementRate(p.engagement, p.views), 0) / totalPosts
        : 0

    const perPost = sorted.map((p) => ({
      id: p.id,
      text: p.text,
      publishedAt: p.publishedAt?.toISOString() ?? null,
      views: p.views,
      likes: p.likes,
      replies: p.replies,
      reposts: p.reposts,
      quotes: p.quotes,
      engagement_rate: postEngagementRate(p.engagement, p.views),
      vs_baseline:
        baselineViews === 0
          ? 'AT'
          : p.views >= Math.round(baselineViews * 1.2)
            ? 'ABOVE'
            : p.views <= Math.round(baselineViews * 0.6)
              ? 'BELOW'
              : 'AT',
      hour_utc: p.publishedAt ? new Date(p.publishedAt).getUTCHours() : null,
    }))

    const summaryLines = [
      `Account baseline (${totalPosts} posts, 7d): avg views ${baselineViews}, avg engagement rate ${baselineER.toFixed(4)}`,
      `Posts (sorted by views desc):`,
      ...perPost.map(
        (p) =>
          `- [${p.vs_baseline}] "${p.text}" → views ${p.views}, likes ${p.likes}, replies ${p.replies}, reposts ${p.reposts}, quotes ${p.quotes}, ER ${p.engagement_rate}, hour_utc ${p.hour_utc}`,
      ),
    ].join('\n')

    const insights = await this.analyzePerformance(summaryLines, perPost, {
      baselineViews,
      baselineER,
    })

    // ── Persist AiLearningRun ──
    const learningRun = await this.learningRunRepo.create({
      accountId,
      personaId: persona?.id ?? null,
      metricsSummary: {
        windowDays: 7,
        postCount: withMetrics.length,
        totalViews: sumViews,
        totalEngagement: withMetrics.reduce((s, p) => s + p.engagement, 0),
        baselineViews,
        baselineER: Number(baselineER.toFixed(4)),
        topPostIds: top.map((p) => p.id),
        bottomPostIds: bottom.map((p) => p.id),
      } as unknown as Prisma.InputJsonValue,
      insights,
      promptDelta: insights,
    })

    // ── Append/ringkas learningNotes persona (cap 2000) ──
    if (persona) {
      const existing = persona.learningNotes ?? ''
      const merged = existing ? `${existing}\n- ${insights}` : `- ${insights}`
      let capped = merged
      if (merged.length > 2000) {
        try {
          capped = await this.summarizeLearningNotes(merged)
        } catch {
          capped = clipToCharLimit(merged, 2000)
        }
      }
      await this.personaRepo.update(persona.id, { learningNotes: capped })
    }

    await this.llmLog.create({
      userId: persona?.userId ?? '',
      prompt: summaryLines,
      generatedText: insights,
      model: '',
      tokensIn: 0,
      tokensOut: 0,
      durationMs: 0,
      topic: 'learning-daily',
      source: 'ai-automation',
    }).catch(() => undefined)

    return { success: true, learningRunId: learningRun.id, postCount: withMetrics.length }
  }

  /** Ringkas learningNotes saat > cap — recursive summarization + anti prompt-echo (parity worker). */
  private async summarizeLearningNotes(notes: string): Promise<string> {
    const response = await this.llm.generate({
      messages: [
        {
          role: 'system',
          content:
            'You are an analytics memory keeper for a Threads auto-post system. Condense the accumulated performance notes below into a tight structured summary (max 1900 characters) to guide future post generation. Keep ONLY: measurable facts (baseline views/ER, best posting hour, topics/formats that worked, what failed, explicit no-gos), and the most recent insights with higher priority. Use exactly two markdown sections: ## Fakta stabil then ## Insight terbaru. Write in the same language as the notes. End on a complete sentence — never cut mid-sentence. CRITICAL: OUTPUT ONLY the summary itself. Never repeat, paraphrase, or mention these instructions; no meta text like "Let\'s draft", "From the notes", or "We need to". Start directly with "## Fakta stabil".',
        },
        { role: 'user', content: notes.slice(0, 6000) },
      ],
      temperature: 0.2,
      maxTokens: 700,
    })
    const raw = response.content.trim()
    const headerIdx = raw.lastIndexOf('## Fakta stabil')
    const start = headerIdx >= 0 ? headerIdx : 0
    let clean = start > 0 ? raw.slice(start) : raw
    const lines = clean.split('\n')
    while (
      lines.length &&
      /^(end on|but we need|let'?s|we(?:'ll| need| must)|the draft|from the notes)/i.test(
        lines[lines.length - 1].trim(),
      )
    ) {
      lines.pop()
    }
    clean = lines.join('\n').trim()
    return clipToCharLimit(clean, 2000)
  }

  /** Analisa performa per post vs baseline → JSON terstruktur; fallback insight plain text. */
  private async analyzePerformance(
    summary: string,
    perPost: Array<Record<string, unknown>>,
    baseline: { baselineViews: number; baselineER: number },
  ): Promise<string> {
    const schema = `{
  "per_post": [{ "id": string, "vs_baseline": "ABOVE|AT|BELOW", "views": number, "engagement_rate": number, "possible_reason": string }],
  "patterns": string[],
  "actions": string[]
}`
    try {
      const response = await this.llm.generate({
        messages: [
          {
            role: 'system',
            content: `You are a Threads content analyst. Diagnose why each post performed relative to the account baseline (views & engagement rate) and extract actionable patterns.
Answer the spirit of: "kenapa post ini cuma N views? kenapa engagement rendah? apa yang bisa dinaikkan?"
Rules:
- Output ONLY valid JSON matching EXACTLY this schema (no markdown, no extra text):
${schema}
- per_post[].possible_reason: 1 short clause each (hook lemah, topik jenuh, jam kurang tepat, terlalu panjang, dll — hanya jika didukung data).
- patterns: 2-4 concise findings about what worked/not (each ≤ 160 chars).
- actions: 2-4 concrete, testable next actions (each ≤ 160 chars).
- If sample is small (<5 posts) or baseline is 0, say so in patterns and do NOT overfit to noise.
- Without demographic data, never claim "audience not targeted" as fact — phrase as hypothesis (ER rendah bisa mengindikasikan hook/audience mismatch).`,
          },
          { role: 'user', content: summary },
        ],
        temperature: 0.4,
        maxTokens: 800,
      })

      const fence = response.content.match(/```(?:json)?\s*([\s\S]*?)```/i)
      const candidate = fence ? fence[1] : response.content
      let structured: {
        per_post?: Array<{ id?: string; vs_baseline?: string; views?: number; engagement_rate?: number; possible_reason?: string }>
        patterns?: string[]
        actions?: string[]
      } | null = null
      try {
        structured = JSON.parse(candidate)
      } catch {
        structured = null
      }

      if (structured && structured.patterns) {
        const lines: string[] = []
        if (Array.isArray(structured.per_post)) {
          for (const p of structured.per_post) {
            lines.push(
              `- [${p.vs_baseline ?? '?'}] ${p.id ?? ''} views ${p.views ?? 0} (baseline ${baseline.baselineViews}), ER ${p.engagement_rate ?? 0}${p.possible_reason ? ` — ${p.possible_reason}` : ''}`,
            )
          }
        }
        lines.push('', 'Pola:', ...structured.patterns.map((x) => `- ${x}`))
        if (structured.actions?.length) {
          lines.push('', 'Aksi:', ...structured.actions.map((x) => `- ${x}`))
        }
        return lines.join('\n').slice(0, 1500)
      }
      return this.summarizeInsights(summary)
    } catch {
      return 'No significant patterns detected in the last 7 days.'
    }
  }

  /** LLM ringkas pola performa → insight singkat (plain text, fallback). */
  private async summarizeInsights(summary: string): Promise<string> {
    try {
      const response = await this.llm.generate({
        messages: [
          {
            role: 'system',
            content:
              'You are a Threads content analyst. Based on the post performance summary, write 2-4 concise bullet insights (each ≤ 200 chars, TOTAL ≤ 700 chars). Plain text only, one bullet per line starting with "- ". No prose paragraphs. End on a complete sentence.',
          },
          { role: 'user', content: summary },
        ],
        temperature: 0.4,
        maxTokens: 300,
      })
      const text = response.content.trim().slice(0, 1500)
      return text.length > 0 ? text : 'No significant patterns detected in the last 7 days.'
    } catch {
      return 'No significant patterns detected in the last 7 days.'
    }
  }
}
