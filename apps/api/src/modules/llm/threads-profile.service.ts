import { Injectable, Logger, BadRequestException, ServiceUnavailableException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'
import { Prisma } from '@prisma/client'
import { PrismaService } from '../../config/database/prisma.service'
import { AiPersonaRepository } from './ports'
import { LLMClient } from './llm.client'
import { parseThreadsUsername } from './threads-url'

const APIFY_ACTOR = 'george.the.developer~threads-scraper'
const APIFY_BASE = 'https://api.apify.com/v2'
const SCRAPE_TIMEOUT_MS = 120_000
const SCRAPE_POLL_MS = 5_000
const COOLDOWN_MS = 60_000
const MAX_POSTS = 3

export interface ThreadsProfileScrape {
  displayName: string
  username: string
  bio: string
  posts: string[] // hanya teks (sesuai keputusan: tanpa metrik)
}

interface ApifyRun {
  id: string
  status: 'READY' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'TIMED-OUT' | 'ABORTED'
  defaultDatasetId?: string
}

/**
 * Scrape profil Threads publik via Apify actor (managed anti-bot/proxy) →
 * hanya teks (bio + 3 post teratas) → analisis LLM → buat AiPersona baru.
 * Key opsional: tanpa APIFY_API_KEY fitur mati graceful (pola sama trending).
 */
@Injectable()
export class ThreadsProfileService {
  private readonly logger = new Logger(ThreadsProfileService.name)
  private readonly cooldown = new Map<string, number>()

  constructor(
    private prisma: PrismaService,
    private personaRepo: AiPersonaRepository,
    private llmClient: LLMClient,
    private config: ConfigService,
  ) {}

  isConfigured(): boolean {
    return Boolean(this.config.get<string>('APIFY_API_KEY'))
  }

  /** Fallback bio via IG public web_profile_info (bio Threads sinkron dengan IG).
   * Catatan: IG rate-limit fingerprint TLS non-browser (node/axios sering 429) — 1 attempt saja. */
  private async fetchIgBio(username: string): Promise<string> {
    try {
      const res = await axios.get(
        `https://i.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`,
        {
          timeout: 10_000,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'X-IG-App-ID': '936619743392459',
          },
        },
      )
      const bio = res.data?.data?.user?.biography
      const out = typeof bio === 'string' ? bio.trim() : ''
      if (out) this.logger.log(`Bio @${username} diperoleh dari IG`)
      return out
    } catch (err) {
      // 429 = rate-limit fingerprint node (diketahui) — jangan log noise; kegagalan lain → warn
      const code = (err as { response?: { status?: number } })?.response?.status
      if (code !== 429) {
        this.logger.warn(`IG bio fallback failed for @${username}: ${(err as Error).message}`)
      }
      return ''
    }
  }

  /** Fallback bio dari meta og:description halaman publik (actor kadang return bio kosong). */
  private async fetchPublicBio(username: string): Promise<string> {
    try {
      const res = await axios.get<string>(`https://www.threads.com/@${username}`, {
        timeout: 10_000,
        maxContentLength: 2 * 1024 * 1024,
        responseType: 'text',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html',
        },
      })
      const html = res.data ?? ''
      const meta = html.match(
        /<meta[^>]*(?:name="description"|property="og:description")[^>]*content="([^"]{1,500})"/i,
      )
      if (!meta) return ''
      // og:description berbentuk "67.4K Followers • 1.4K Threads • {bio}" → buang segmen metrik
      let bio = meta[1].replace(/&#x([0-9a-f]+);/gi, (_, h) =>
        String.fromCodePoint(parseInt(h, 16)),
      ).replace(/&amp;/g, '&')
      bio = bio.replace(/(?:\d[\d.,KMB]*\s+(?:Followers|Threads|Posts)\s*[•·]\s*){1,3}/gi, '').trim()
      return bio
    } catch (err) {
      this.logger.warn(`Public bio fallback failed for @${username}: ${(err as Error).message}`)
      return ''
    }
  }

  /** Ekstrak username dari URL / handle threads (host-agnostik: threads.net | threads.com). */
  parseUsername(input: string): string {
    const username = parseThreadsUsername(input)
    if (!username) {
      throw new BadRequestException(
        'URL/handle Threads tidak dikenali — contoh: https://www.threads.com/@username',
      )
    }
    return username
  }

  /** Cooldown 60s per username (etika scraping + hemat kredit Apify). */
  private assertCooldown(username: string) {
    const last = this.cooldown.get(username.toLowerCase())
    if (last && Date.now() - last < COOLDOWN_MS) {
      throw new BadRequestException(
        'Baru saja dianalisis — tunggu ~1 menit sebelum mencoba profil yang sama lagi.',
      )
    }
  }

  async scrapeProfile(username: string): Promise<ThreadsProfileScrape> {
    const apiKey = this.config.get<string>('APIFY_API_KEY')
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'Fitur profil belum aktif — atur APIFY_API_KEY di .env (console.apify.com/settings/integrations).',
      )
    }
    this.assertCooldown(username)
    this.cooldown.set(username.toLowerCase(), Date.now())

    // 1) Start run actor
    const runRes = await fetch(
      `${APIFY_BASE}/acts/${APIFY_ACTOR}/runs?token=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          usernames: [username],
          scrapePosts: true,
          maxPosts: MAX_POSTS,
          includeReplies: false,
          includeReposts: false,
        }),
      },
    )
    if (!runRes.ok) {
      const body = await runRes.text().catch(() => '')
      this.logger.error(`Apify run start failed (${runRes.status}): ${body.slice(0, 200)}`)
      throw new ServiceUnavailableException('Gagal memulai scraping di Apify — coba lagi nanti.')
    }
    const runJson = (await runRes.json()) as { data: ApifyRun }
    const runId = runJson.data?.id
    if (!runId) throw new ServiceUnavailableException('Apify tidak mengembalikan run id.')

    // 2) Poll status (max 120s) — READY/RUNNING = masih berjalan
    const deadline = Date.now() + SCRAPE_TIMEOUT_MS
    let run = runJson.data
    while (run.status === 'READY' || run.status === 'RUNNING' || run.status === undefined) {
      if (Date.now() > deadline) {
        throw new ServiceUnavailableException('Scraping timeout — coba lagi nanti.')
      }
      await new Promise((r) => setTimeout(r, SCRAPE_POLL_MS))
      const statusRes = await fetch(`${APIFY_BASE}/actor-runs/${runId}?token=${apiKey}`)
      if (!statusRes.ok) throw new ServiceUnavailableException('Gagal cek status Apify.')
      run = ((await statusRes.json()) as { data: ApifyRun }).data
    }
    if (run.status !== 'SUCCEEDED') {
      throw new BadRequestException(
        `Scraping gagal (${run.status}) — profil mungkin privat atau username salah.`,
      )
    }

    // 3) Ambil dataset items
    if (!run.defaultDatasetId) throw new ServiceUnavailableException('Dataset Apify kosong.')
    const itemsRes = await fetch(
      `${APIFY_BASE}/datasets/${run.defaultDatasetId}/items?token=${apiKey}`,
    )
    if (!itemsRes.ok) throw new ServiceUnavailableException('Gagal ambil data Apify.')
    const items = (await itemsRes.json()) as Array<Record<string, unknown>>

    // Ekstrak hanya teks: profile (bio) + 3 post teratas (pinned biasanya paling atas)
    const profile = items.find((i) => i.type === 'profile') as
      | { displayName?: string; username?: string; bio?: string; biography?: string }
      | undefined
    const posts = items
      .filter((i) => i.type === 'post' && typeof i.postText === 'string' && (i.postText as string).trim())
      .slice(0, MAX_POSTS)
      .map((i) => String(i.postText).trim())

    if (!profile && posts.length === 0) {
      throw new BadRequestException(
        'Tidak ada data publik ditemukan untuk profil ini (privat/username salah?).',
      )
    }

    // Layered bio: actor → IG web_profile_info (bio Threads ≈ IG) → og:description publik
    let bio = (profile?.bio ?? profile?.biography ?? '').trim()
    if (!bio) bio = await this.fetchIgBio(username)
    if (!bio) bio = await this.fetchPublicBio(username)
    if (bio) this.logger.log(`Bio @${username} diperoleh dari fallback publik`)

    return {
      displayName: profile?.displayName?.trim() || `@${username}`,
      username,
      bio,
      posts,
    }
  }

  /** Analisis bio + 3 post → buat AiPersona baru (learningNotes = insight). */
  async analyzeAndCreatePersona(
    userId: string,
    url: string,
    jobId: string | null = null,
    accountId?: string,
  ) {
    const username = this.parseUsername(url)
    const scraped = await this.scrapeProfile(username)

    // Persona di-scope ke akun yang sedang dipakai user (accountId dari request, divalidasi milik user).
    // Fallback: akun pertama user (backward compat utk caller lama yang tidak kirim accountId).
    let account = null
    if (accountId) {
      account = await this.prisma.account.findFirst({
        where: { id: accountId, userId },
        select: { id: true },
      })
      if (!account) {
        throw new BadRequestException('Account not found or does not belong to user')
      }
    }
    if (!account) {
      account = await this.prisma.account.findFirst({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      })
    }

    const analysis = await this.analyzeWithLLM(scraped)

    const persona = await this.prisma.aiPersona.create({
      data: {
        userId,
        accountId: account?.id ?? null,
        jobId,
        displayName: scraped.displayName,
        personaType: analysis.personaType,
        niche: analysis.niche,
        voiceStyle: analysis.voiceStyle,
        language: analysis.language || 'id',
        bio: scraped.bio.slice(0, 500) || null,
        targetAudience: analysis.targetAudience as Prisma.InputJsonValue,
        goals: [],
        links: [],
        learningNotes: analysis.learningNotes.slice(0, 2000),
        isActive: true,
      },
    })

    return {
      persona,
      username,
      strengths: analysis.strengths,
      recommendations: analysis.recommendations,
      analysis: analysis.summary,
    }
  }

  private async analyzeWithLLM(scraped: ThreadsProfileScrape): Promise<{
    personaType: string
    niche: string
    voiceStyle: string
    language: string
    targetAudience: Record<string, unknown>
    strengths: string[]
    recommendations: string[]
    learningNotes: string
    summary: string
  }> {
    const content = [
      `Nama profil: ${scraped.displayName} (@${scraped.username})`,
      scraped.bio ? `Bio: ${scraped.bio}` : null,
      `3 post terakhir:`,
      ...scraped.posts.map((p, i) => `${i + 1}. "${p}"`),
    ]
      .filter((x): x is string => x !== null)
      .join('\n')

    const SYSTEM_PROMPT = `You analyze a public Threads profile (bio + 3 latest posts) to build a content persona for a Threads auto-posting app.
Answer in the persona's language (Indonesian if the profile content is Indonesian).
Output ONLY valid JSON (no markdown) with EXACTLY this shape:
{
  "personaType": "founder" | "company" | "influencer" | "reviewer" | "other",
  "niche": string (≤120 chars),
  "voiceStyle": string (≤150 chars, e.g. "casual, witty, opinionated"),
  "language": "id" | "en",
  "targetAudience": { "geo": string|null, "interests": string[] },
  "strengths": string[] (3-4, each ≤120 chars — what works in their posts: hooks, topics, format),
  "recommendations": string[] (3-4, each ≤160 chars — actionable for Threads posts ≤500 chars, no hashtag spam),
  "learningNotes": string (≤800 chars — summary of what works + guardrails, for the persona prompt),
  "summary": string (≤400 chars — 1-paragraph verdict)
}
Base everything ONLY on the provided profile content. If sample is tiny, say so in learningNotes and avoid overfitting.`

    // Parse toleran: ekstrak objek JSON pertama-ke-terakhir, abaikan teks di luar
    const extractJson = (text: string): Record<string, unknown> | null => {
      const start = text.indexOf('{')
      const end = text.lastIndexOf('}')
      if (start === -1 || end === -1 || end <= start) return null
      try {
        const parsed = JSON.parse(text.slice(start, end + 1))
        return parsed && typeof parsed === 'object' ? parsed : null
      } catch {
        return null
      }
    }

    const attempt = async (temperature: number, systemNote: string) =>
      this.llmClient.generate({
        messages: [
          { role: 'system', content: SYSTEM_PROMPT + '\n' + systemNote },
          { role: 'user', content },
        ],
        temperature,
        maxTokens: 1400, // anti-truncate: learningNotes 800 + strengths + recommendations + summary
      })

    // Attempt 1: temp 0.5
    let response = await attempt(0.5, '')
    let parsed = extractJson(response.content)

    if (!parsed) {
      // Attempt 2 (retry 1×): temp 0.3 + instruksi ketat
      this.logger.warn(
        `LLM persona-analysis JSON parse failed (attempt 1). Raw head: ${response.content.slice(0, 160)}`,
      )
      response = await attempt(
        0.3,
        'CRITICAL: your previous response was NOT valid JSON and was rejected. OUTPUT ONLY the JSON object — no markdown fences, no commentary before or after the JSON.',
      )
      parsed = extractJson(response.content)
    }

    if (!parsed) {
      // Fallback konservatif TERLABEL (jangan diam-diam): learningNotes berpenanda ⚠️
      this.logger.error(
        `LLM persona-analysis JSON parse failed after retry. Raw head: ${response.content.slice(0, 160)}`,
      )
      return {
        personaType: 'other',
        niche: scraped.bio.slice(0, 120) || scraped.displayName,
        voiceStyle: 'authentic, casual',
        language: 'id',
        targetAudience: {},
        strengths: [],
        recommendations: [],
        learningNotes:
          `⚠️ Analisis tidak lengkap — LLM gagal menghasilkan JSON valid. ` +
          `Persona dibuat dari profil publik @${scraped.username}. ` +
          (scraped.bio ? `Bio: ${scraped.bio.slice(0, 200)}. ` : '') +
          'Coba generate ulang nanti.',
        summary: `⚠️ Persona @${scraped.username} dibuat dari profil publik (${scraped.posts.length} post) — analisis LLM gagal, data tidak lengkap.`,
      }
    }

    const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback)
    const arr = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []

    return {
      personaType: ['founder', 'company', 'influencer', 'reviewer', 'other'].includes(
        str(parsed.personaType),
      )
        ? (parsed.personaType as string)
        : 'other',
      niche: str(parsed.niche, scraped.bio.slice(0, 120) || scraped.displayName).slice(0, 120),
      voiceStyle: str(parsed.voiceStyle, 'authentic, casual').slice(0, 150),
      language: str(parsed.language, 'id') === 'en' ? 'en' : 'id',
      targetAudience:
        parsed.targetAudience && typeof parsed.targetAudience === 'object'
          ? (parsed.targetAudience as Record<string, unknown>)
          : {},
      strengths: arr(parsed.strengths).slice(0, 4),
      recommendations: arr(parsed.recommendations).slice(0, 4),
      learningNotes: str(parsed.learningNotes, '').slice(0, 2000),
      summary: str(parsed.summary, '').slice(0, 400),
    }
  }
}
