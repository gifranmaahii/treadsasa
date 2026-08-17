import { Injectable } from '@nestjs/common'
import { PROMPT_TEMPLATES } from '../prompts/templates'
import {
  defaultTimeSlots,
  slotsInHorizon,
  isSlotInPreferredTimes,
  msUntilNextMidnight,
} from '../audience-timing'
import { normalizeDraft, validateDraft } from '../draft'
import type { CtaLink } from '../goals'
import { UseCaseError } from './llm-drafts.helper'
import {
  AiAutomationRepository,
  AiAutomationSkipRepository,
  LlmLogPort,
  MediaRepository,
  PostRepository,
  PublishLimitPort,
  QueuePort,
  ScheduledPostRepository,
} from '../ports'
import { LLMClientPort } from '../adapters'

export const HORIZON_DAYS = 3

/** Round-robin CTA per persona (shared di worker use case — parity dgn worker lama). */
const ctaCursor = new Map<string, number>()

export interface RefillInput {
  automationId: string
}

export interface RefillResult {
  generated: number
  skipped: number
}

export interface RunSlotInput {
  automationId: string
  slotTime: string
  slotIndex: number
}

export type RunSlotResult =
  | { success: true; postId: string; scheduledAt: string }
  | { skipped: string }

interface GenerateContext {
  automationId: string
  accountId: string
  userId: string
  providerAccountId: string
  accessTokenEncrypted: string
  timezone: string
  ctaRate: number
  bioRate: number
  postsPerDay: number
  withImages: boolean
  topicsPool: unknown
  persona: {
    id: string
    displayName: string
    personaType: string
    niche: string | null
    voiceStyle: string | null
    bio: string | null
    language: string
    targetAudience: unknown
    learningNotes: string | null
    goals: string[]
    links: unknown
    trendingCache?: unknown
    trendingFetchedAt?: Date | null
    trendNote?: unknown
    trendNoteExpiresAt?: Date | null
  }
}

function freshTrending(
  cache: unknown,
  fetchedAt?: Date | null,
): Array<{ title: string; url: string; source: string; publishedAt?: string | null }> | undefined {
  if (!Array.isArray(cache)) return undefined
  if (fetchedAt && Date.now() - fetchedAt.getTime() > 24 * 3600_000) return undefined
  return cache as Array<{ title: string; url: string; source: string; publishedAt?: string | null }>
}

function shouldAttachImage(
  withImages: boolean,
  postsPerDay: number,
  slotIndex: number,
  dateKey: string,
): boolean {
  if (!withImages || postsPerDay < 2) return false
  const imageCount = Math.floor(postsPerDay / 2)
  const dayOfYear = Math.floor(
    (Date.parse(`${dateKey}T00:00:00Z`) - Date.parse(`${dateKey.slice(0, 4)}-01-01T00:00:00Z`)) /
      86_400_000,
  )
  return (dayOfYear + slotIndex) % postsPerDay < imageCount
}

function nextCtaLink(
  personaId: string,
  links: CtaLink[] | null | undefined,
  mode: 'bio' | 'reply' = 'reply',
): CtaLink | null {
  if (!Array.isArray(links) || links.length === 0) return null
  const valid = links.filter((l) => {
    if (!l || typeof l.title !== 'string') return false
    if (mode === 'bio') return l.type === 'bio'
    return typeof l.url === 'string' && l.url.length > 0 && l.type !== 'bio'
  })
  if (valid.length === 0) return null
  const idx = (ctaCursor.get(personaId) ?? 0) % valid.length
  ctaCursor.set(personaId, idx + 1)
  return valid[idx]
}

@Injectable()
export class ScheduleEngineService {
  constructor(
    protected readonly automationRepo: AiAutomationRepository,
    protected readonly scheduledPostRepo: ScheduledPostRepository,
    protected readonly skipRepo: AiAutomationSkipRepository,
    protected readonly postRepo: PostRepository,
    protected readonly mediaRepo: MediaRepository,
    protected readonly queue: QueuePort,
    protected readonly llm: LLMClientPort,
    protected readonly publishLimit: PublishLimitPort,
    protected readonly llmLog: LlmLogPort,
  ) {}

  /** generateAndSchedulePost — parity worker (image lock, CTA/BIO throttle, prompt, validate, P2002 guard, publish enqueue). */
  protected async generateAndSchedulePost(
    ctx: GenerateContext,
    scheduledAt: Date,
    slotIndex: number,
  ): Promise<{ success: true; postId: string; scheduledAt: string } | { skipped: string } | null> {
    const dateKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: ctx.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(scheduledAt)

    const attachImage = shouldAttachImage(ctx.withImages, ctx.postsPerDay, slotIndex, dateKey)
    const personaImage = attachImage ? await this.mediaRepo.pickUnusedPersonaImage(ctx.persona.id) : null

    // CTA throttle: prioritas BIO → reply → organic; burst guard (2+/3 post terakhir ber-CTA → organic)
    const recentCtaCount = await this.postRepo.recentCtaCount(ctx.automationId, 3)
    const burstGuard = recentCtaCount >= 2
    const bioCta = !burstGuard && ctx.bioRate > 0 && Math.random() * 100 < ctx.bioRate
    const replyCta = !bioCta && !burstGuard && ctx.ctaRate > 0 && Math.random() * 100 < ctx.ctaRate
    const ctaLink = bioCta
      ? nextCtaLink(ctx.persona.id, ctx.persona.links as CtaLink[] | null | undefined, 'bio')
      : replyCta
        ? nextCtaLink(ctx.persona.id, ctx.persona.links as CtaLink[] | null | undefined, 'reply')
        : null
    const ctaStyle = ctaLink ? (bioCta ? 'bio' : 'reply') : null

    // Rate limit Meta sebelum enqueue
    const limit = await this.publishLimit.getRemaining(ctx.providerAccountId, ctx.accessTokenEncrypted)
    if (limit.remaining <= 0) return null

    const topic = pickTopic(ctx.topicsPool)
    const templates = PROMPT_TEMPLATES.generateFromPersona({
      displayName: ctx.persona.displayName,
      personaType: ctx.persona.personaType || 'other',
      niche: ctx.persona.niche ?? undefined,
      voiceStyle: ctx.persona.voiceStyle ?? undefined,
      bio: ctx.persona.bio ?? undefined,
      language: ctx.persona.language || 'id',
      targetAudience: ctx.persona.targetAudience as Record<string, unknown> | null,
      learningNotes: ctx.persona.learningNotes,
      goals: ctx.persona.goals,
      ctaLink,
      imageContext: personaImage
        ? `Judul: ${personaImage.title}\nDeskripsi: ${personaImage.description}`
        : undefined,
      trending: freshTrending(ctx.persona.trendingCache, ctx.persona.trendingFetchedAt),
      trendNote:
        ctx.persona.trendNote &&
        ctx.persona.trendNoteExpiresAt &&
        ctx.persona.trendNoteExpiresAt.getTime() > Date.now()
          ? (ctx.persona.trendNote as Record<string, unknown>)
          : undefined,
      topic,
      count: 1,
    })

    let llmResponse = await this.llm.generate({
      messages: [
        { role: 'system', content: templates.system },
        { role: 'user', content: templates.user },
      ],
      temperature: 0.6,
      maxTokens: 600,
    })

    // Checker + retry ≤2× (parity worker)
    const lastPost = await this.postRepo.findLastSuccessful(ctx.accountId)
    let messages: Parameters<LLMClientPort['generate']>[0]['messages'] = [
      { role: 'system', content: templates.system },
      { role: 'user', content: templates.user },
    ]
    let text: string | null = null
    let lastReason = 'unknown'
    for (let attempt = 0; attempt < 3; attempt++) {
      const normalized = normalizeDraft(llmResponse.content)
      const check = validateDraft(normalized, { lastPost })
      if (check.ok) {
        text = check.text as string
        break
      }
      lastReason = check.reason as string
      if (attempt >= 2) break
      messages = [
        { role: 'system', content: templates.system },
        { role: 'user', content: templates.user },
        { role: 'assistant', content: llmResponse.content },
        {
          role: 'user',
          content: `Format yang kamu hasilkan tidak valid (${lastReason}). Output ONLY the post text: tanpa label, tanpa JSON, tanpa kutip, tanpa pembahasan — baris pertama adalah post-nya. Tulis ulang sekarang.`,
        },
      ]
      llmResponse = await this.llm.generate({ messages, temperature: 0.5, maxTokens: 600 })
    }
    if (!text) return { skipped: `invalid_${lastReason}` }

    const post = await this.postRepo.create({
      accountId: ctx.accountId,
      userId: ctx.userId,
      text,
      mediaUrls: personaImage ? [personaImage.url] : [],
      status: 'SCHEDULED',
      automationId: ctx.automationId,
      ctaLink: ctaLink ? (ctaLink as unknown as object) : undefined,
      ctaStyle,
    })

    if (personaImage) {
      await this.mediaRepo.attachToPost(post.id, personaImage.id)
    }

    let scheduledPost
    try {
      scheduledPost = await this.scheduledPostRepo.create({
        postId: post.id,
        userId: ctx.userId,
        accountId: ctx.accountId,
        scheduledAt,
      })
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') {
        await this.postRepo.delete(post.id).catch(() => undefined)
        return null
      }
      throw err
    }

    const publishJobId = await this.queue.enqueuePublish({
      postId: post.id,
      accountId: ctx.accountId,
      userId: ctx.userId,
      scheduledAt,
    })
    if (publishJobId) {
      await this.scheduledPostRepo.setJobId(scheduledPost.id, publishJobId)
    }

    await this.llmLog.create({
      userId: ctx.userId,
      prompt: templates.user,
      generatedText: llmResponse.content,
      model: llmResponse.model,
      tokensIn: llmResponse.tokensIn,
      tokensOut: llmResponse.tokensOut,
      durationMs: llmResponse.durationMs,
      tone: ctx.persona.voiceStyle ?? undefined,
      topic: topic ?? ctx.persona.niche ?? undefined,
      source: 'ai-automation',
    })

    return { success: true, postId: post.id, scheduledAt: scheduledAt.toISOString() }
  }

  protected async loadContext(automationId: string): Promise<GenerateContext | null> {
    const ctx = await this.automationRepo.findByIdWithContext(automationId)
    if (!ctx?.automation || !ctx.automation.enabled) return null
    if (!ctx.persona || !ctx.account || ctx.account.threadsTokenStatus !== 'VALID') return null
    return {
      automationId: ctx.automation.id,
      accountId: ctx.automation.accountId,
      userId: ctx.account.userId,
      providerAccountId: ctx.account.providerAccountId,
      accessTokenEncrypted: ctx.account.accessToken,
      timezone: ctx.automation.timezone,
      ctaRate: ctx.automation.ctaRate,
      bioRate: ctx.automation.bioRate,
      postsPerDay: ctx.automation.postsPerDay,
      withImages: ctx.automation.withImages,
      topicsPool: ctx.automation.topicsPool,
      persona: ctx.persona,
    }
  }
}

/** Refill: pre-gen horizon 3 hari + enqueue run-slot + self-schedule refill besok. */
@Injectable()
export class RefillScheduleUseCase extends ScheduleEngineService {
  constructor(
    automationRepo: AiAutomationRepository,
    scheduledPostRepo: ScheduledPostRepository,
    skipRepo: AiAutomationSkipRepository,
    postRepo: PostRepository,
    mediaRepo: MediaRepository,
    queue: QueuePort,
    llm: LLMClientPort,
    publishLimit: PublishLimitPort,
    llmLog: LlmLogPort,
  ) {
    super(
      automationRepo,
      scheduledPostRepo,
      skipRepo,
      postRepo,
      mediaRepo,
      queue,
      llm,
      publishLimit,
      llmLog,
    )
  }

  async execute(input: RefillInput & { userId?: string }): Promise<RefillResult> {
    const ctx = await this.automationRepo.findByIdWithContext(input.automationId)
    if (!ctx?.automation) throw new UseCaseError(404, 'Automation not found')
    if (input.userId !== undefined && ctx.automation.userId !== input.userId) {
      throw new UseCaseError(404, 'Automation not found')
    }
    if (!ctx.automation.enabled) return { generated: 0, skipped: 0 }
    if (!ctx.account || ctx.account.threadsTokenStatus !== 'VALID') return { generated: 0, skipped: 0 }
    if (!ctx.persona) return { generated: 0, skipped: 0 }

    const { automation } = ctx
    const times =
      automation.preferredTimes.length > 0
        ? automation.preferredTimes.slice(0, automation.postsPerDay)
        : defaultTimeSlots({ timezone: automation.timezone }).slots.slice(0, automation.postsPerDay)
    const slots = slotsInHorizon(times, automation.timezone, HORIZON_DAYS)
    if (slots.length === 0) return { generated: 0, skipped: 0 }

    const skippedRows = await this.skipRepo.listByAutomation(automation.id)
    const skippedSet = new Set(skippedRows.map((s) => Math.round(s.slotTime.getTime() / 60_000)))

    const taken = new Set(
      await this.scheduledPostRepo.slotTaken(
        automation.accountId,
        automation.id,
        slots[0].runAt.getTime() - 60_000,
      ),
    )

    const missing = slots.filter(
      (s) =>
        !taken.has(Math.round(s.runAt.getTime() / 60_000)) &&
        !skippedSet.has(Math.round(s.runAt.getTime() / 60_000)),
    )

    // Run-slot safety net per slot kosong
    const dateFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: automation.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    for (const slot of missing) {
      const delay = Math.max(0, slot.runAt.getTime() - Date.now())
      const jobId = `ai-auto-${automation.accountId}-${dateFmt.format(slot.runAt)}-${slot.index}`
      await this.queue.enqueueRunSlot({
        jobId,
        delay,
        accountId: automation.accountId,
        automationId: automation.id,
        slotTime: slot.runAt.toISOString(),
        slotIndex: slot.index,
      })
    }

    // Prune skip lewat > 7 hari
    await this.skipRepo.deleteOlderThan(automation.id, new Date(Date.now() - 7 * 86_400_000)).catch(() => 0)

    if (missing.length === 0) return { generated: 0, skipped: taken.size }

    // Self-schedule refill besok (parity worker scheduleNextRefill)
    await this.queue
      .enqueueRefill(
        { id: automation.id, accountId: automation.accountId, timezone: automation.timezone },
        msUntilNextMidnight(automation.timezone),
      )
      .catch(() => undefined)

    const genCtx = await this.loadContext(automation.id)
    if (!genCtx) return { generated: 0, skipped: 0 }

    let generated = 0
    for (const slot of missing) {
      try {
        const res = await this.generateAndSchedulePost(genCtx, slot.runAt, slot.index)
        if (res && 'success' in res) generated++
      } catch {
        // slot gagal → lanjut (worker parity: per-slot try/catch)
      }
    }
    await this.automationRepo.updateLastRunAt(automation.id)
    return { generated, skipped: taken.size }
  }
}

/** Run-slot: safety net — generate 1 post tepat waktu bila slot masih kosong. */
@Injectable()
export class RunSlotUseCase extends ScheduleEngineService {
  constructor(
    automationRepo: AiAutomationRepository,
    scheduledPostRepo: ScheduledPostRepository,
    skipRepo: AiAutomationSkipRepository,
    postRepo: PostRepository,
    mediaRepo: MediaRepository,
    queue: QueuePort,
    llm: LLMClientPort,
    publishLimit: PublishLimitPort,
    llmLog: LlmLogPort,
  ) {
    super(
      automationRepo,
      scheduledPostRepo,
      skipRepo,
      postRepo,
      mediaRepo,
      queue,
      llm,
      publishLimit,
      llmLog,
    )
  }

  async execute(input: RunSlotInput & { userId?: string }): Promise<RunSlotResult> {
    const ctx = await this.automationRepo.findByIdWithContext(input.automationId)
    if (!ctx?.automation) throw new UseCaseError(404, 'Automation not found')
    if (input.userId !== undefined && ctx.automation.userId !== input.userId) {
      throw new UseCaseError(404, 'Automation not found')
    }
    if (!ctx.automation.enabled) return { skipped: 'automation_disabled' }

    const { automation } = ctx
    const currentTimes =
      automation.preferredTimes.length > 0
        ? automation.preferredTimes.slice(0, automation.postsPerDay)
        : defaultTimeSlots({ timezone: automation.timezone }).slots.slice(0, automation.postsPerDay)
    if (!isSlotInPreferredTimes(input.slotTime, automation.timezone, currentTimes)) {
      return { skipped: 'slot_obsolete' }
    }

    const runAt = new Date(input.slotTime)
    const existing = await this.scheduledPostRepo.findBySlotMinute(
      automation.accountId,
      automation.id,
      runAt,
    )
    if (existing) return { skipped: 'already_scheduled' }

    const skipped = await this.skipRepo.listByAutomation(automation.id)
    const runMinute = Math.round(runAt.getTime() / 60_000)
    if (skipped.some((s) => Math.round(s.slotTime.getTime() / 60_000) === runMinute)) {
      return { skipped: 'user_cancelled' }
    }

    if (!ctx.persona || !ctx.account || ctx.account.threadsTokenStatus !== 'VALID') {
      return { skipped: 'account_invalid' }
    }

    const genCtx = await this.loadContext(automation.id)
    if (!genCtx) return { skipped: 'no_persona' }
    const res = await this.generateAndSchedulePost(genCtx, runAt, input.slotIndex)
    return res ?? { skipped: 'skipped' }
  }
}

function pickTopic(pool: unknown): string | undefined {
  if (!Array.isArray(pool) || pool.length === 0) return undefined
  const idx = Math.floor(Math.random() * pool.length)
  const v = pool[idx]
  return typeof v === 'string' ? v.slice(0, 200) : undefined
}
