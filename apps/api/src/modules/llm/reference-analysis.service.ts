import {
  Injectable,
  Logger,
  BadRequestException,
  HttpException,
  HttpStatus,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'
import { PrismaService } from '../../config/database/prisma.service'
import { AiPersonaRepository } from './ports'
import { LLMClient } from './llm.client'
import { EncryptionService } from '../auth/encryption.service'
import { ThreadsClient } from '../threads/threads.client'
import { AnalyzeReferenceDto } from './dto/reference.dto'
import { ThreadsProfileService } from './threads-profile.service'
import { parseThreadsPostId, parseThreadsUsername } from './threads-url'
import { parseReferenceSections } from './reference-sections'

const MAX_INPUT_CHARS = 50_000
const MAX_LLM_CHARS = 20_000
const MAX_EXCERPT_CHARS = 1_000

export interface ReferenceAnalysisResult {
  id: string
  sourceType: string
  strengths: string[]
  recommendations: string[]
  analysis: string
  appliedToPersona: boolean
}

@Injectable()
export class ReferenceAnalysisService {
  private readonly logger = new Logger(ReferenceAnalysisService.name)

  constructor(
    private prisma: PrismaService,
    private personaRepo: AiPersonaRepository,
    private llmClient: LLMClient,
    private threadsClient: ThreadsClient,
    private encryption: EncryptionService,
    private config: ConfigService,
    private threadsProfile: ThreadsProfileService,
  ) {}

  async analyze(userId: string, dto: AnalyzeReferenceDto): Promise<ReferenceAnalysisResult> {
    return this.runAnalysis(userId, dto, null)
  }

  /** Ekstrak mekanika trend (format remix) dari teks — JSON { name, mechanics[], examples[] }. */
  async analyzeTrend(content: string): Promise<{
    name: string
    mechanics: string[]
    examples: string[]
  }> {
    const response = await this.llmClient.generate({
      messages: [
        {
          role: 'system',
          content:
            'Tugas: ekstrak mekanika TREND FORMAT dari teks user (pola kata, struktur kalimat, aturan substitusi). JAWAB PERSIS SATU OBJEK JSON valid, TANPA kata lain, TANPA penjelasan, TANPA markdown:\n' +
            '{"name": "<nama singkat trend>", "mechanics": ["<mekanika 1>", "... 3-5 butir"], "examples": ["<contoh penerapan 1>", "... 2-3 contoh"]}\n' +
            'Contoh mekanika: "substitusi kata: saya → i, kamu → u", "pola: have/haven\'t + alasan", "awali kalimat dengan X". Bahasa output: Indonesia.',
        },
        { role: 'user', content: content.slice(0, 50_000) },
      ],
      temperature: 0.3,
      maxTokens: 800,
    })
    const raw = response.content.trim()
    // Robust parse: buang code fence, ambil blok JSON, fallback regex per field
    const fenced = raw.replace(/```(?:json)?/gi, '').trim()
    const jsonStart = fenced.indexOf('{')
    const jsonEnd = fenced.lastIndexOf('}')
    let name = ''
    let mechanics: string[] = []
    let examples: string[] = []
    if (jsonStart >= 0 && jsonEnd > jsonStart) {
      try {
        const parsed = JSON.parse(fenced.slice(jsonStart, jsonEnd + 1)) as {
          name?: string
          mechanics?: string[]
          examples?: string[]
        }
        name = parsed.name ?? ''
        mechanics = Array.isArray(parsed.mechanics) ? parsed.mechanics.slice(0, 5) : []
        examples = Array.isArray(parsed.examples) ? parsed.examples.slice(0, 3) : []
      } catch {
        const m = /"name"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(fenced)
        name = m ? m[1] : ''
      }
    }
    return {
      name: name?.slice(0, 80) || 'Trend',
      mechanics,
      examples,
    }
  }

  /**
   * Analisis referensi (dipakai sync langsung ATAU async via worker/queue).
   * `jobId` disimpan utk mapping job BullMQ → row (polling FE).
   */
  async runAnalysis(
    userId: string,
    dto: AnalyzeReferenceDto,
    jobId: string | null,
  ): Promise<ReferenceAnalysisResult> {
    let sourceMeta: Record<string, unknown> = { type: dto.type }
    let content = dto.content ?? ''

    if (dto.type === 'url') {
      if (!dto.url) {
        throw new BadRequestException('url is required for type "url"')
      }
      content = await this.fetchUrlContent(userId, dto.url)
      sourceMeta = { type: 'url', url: dto.url }
    }

    if (!content || content.trim().length === 0) {
      throw new BadRequestException('Reference content is empty — paste text or a valid URL')
    }

    if (content.length > MAX_INPUT_CHARS) {
      throw new BadRequestException(`Reference too large (max ${MAX_INPUT_CHARS} characters)`)
    }

    // Validasi ownership account/persona jika diberikan
    if (dto.accountId) {
      const account = await this.prisma.account.findFirst({
        where: { id: dto.accountId, userId },
        select: { id: true },
      })
      if (!account) {
        throw new BadRequestException('Account not found or does not belong to user')
      }
    }
    let personaId: string | null = null
    if (dto.personaId) {
      const persona = await this.prisma.aiPersona.findFirst({
        where: { id: dto.personaId, userId },
        select: { id: true },
      })
      if (!persona) {
        throw new BadRequestException('Persona not found or does not belong to user')
      }
      personaId = dto.personaId
    }

    const truncated = content.slice(0, MAX_LLM_CHARS)
    const analysis = await this.summarize(truncated)

    const parsed = this.parseSections(analysis)
    if (parsed.strengths.length === 0 || parsed.recommendations.length === 0) {
      // Retry ketat: model kadang memotong output / menulis prosa tanpa bullet (terlihat di E2E)
      this.logger.warn(
        `Reference parse gave ${parsed.strengths.length}S/${parsed.recommendations.length}R — retry strict`,
      )
      try {
        const strict = await this.summarizeStrict(analysis)
        const strictParsed = this.parseSections(strict)
        if (strictParsed.strengths.length) parsed.strengths = strictParsed.strengths
        if (strictParsed.recommendations.length) parsed.recommendations = strictParsed.recommendations
      } catch (err) {
        this.logger.warn(`Reference strict retry failed: ${(err as Error).message}`)
      }
    }
    const rawExcerpt = content.slice(0, MAX_EXCERPT_CHARS)

    const record = await this.prisma.aiReferenceAnalysis.create({
      data: {
        userId,
        accountId: dto.accountId ?? null,
        jobId,
        sourceType: dto.type,
        sourceMeta: sourceMeta as object,
        rawExcerpt,
        analysis,
        strengths: parsed.strengths,
        recommendations: parsed.recommendations,
      },
    })

    // Optional apply-to-persona: append tips ke learningNotes
    let appliedToPersona = false
    if (personaId && parsed.recommendations.length > 0) {
      const persona = await this.prisma.aiPersona.findUnique({ where: { id: personaId } })
      const tips = parsed.recommendations.map((r) => `- ${r}`).join('\n')
      const existing = persona?.learningNotes ?? ''
      const merged = existing ? `${existing}\n${tips}` : tips
      await this.personaRepo.update(personaId, { learningNotes: merged.slice(-2000) })
      appliedToPersona = true
    }

    return {
      id: record.id,
      sourceType: dto.type,
      strengths: parsed.strengths,
      recommendations: parsed.recommendations,
      analysis,
      appliedToPersona,
    }
  }

  /**
   * Fetch konten referensi:
   * - Permalink Threads milik akun user → via Threads API (getPost)
   * - URL lain / permalink publik → axios public fetch (timeout + size cap);
   *   gagal → 400 minta paste text.
   */
  private async fetchUrlContent(userId: string, url: string): Promise<string> {
    // Ekstrak postId dari permalink Threads (host-agnostik: threads.net | threads.com)
    const postId = parseThreadsPostId(url)
    if (postId) {
      const post = await this.prisma.post.findFirst({
        where: { threadsPostId: postId, userId },
        include: { account: true },
      })
      if (post?.account) {
        if (post.account.threadsTokenStatus === 'VALID') {
          try {
            const accessToken = this.encryption.decrypt(post.account.accessToken)
            const tp = await this.threadsClient.getPost(postId, accessToken)
            if (tp?.text) {
              return tp.text
            }
          } catch (err) {
            this.logger.warn(`Threads getPost failed for ${postId}: ${(err as Error).message}`)
          }
        } else {
          // Jujur: bedakan kenapa gagal — token EXPIRED ≠ "link tidak bisa diambil"
          throw new BadRequestException(
            'Token Threads akun ini sudah kedaluwarsa — reconnect akun di Settings, atau paste teks post-nya langsung.',
          )
        }
      }
    }

    // Jalur profil: URL /@username (bukan permalink) → konten bio + post terakhir.
    // Akun terhubung (token VALID) diprioritaskan via API (tanpa biaya); publik via Apify scrapeProfile.
    const username = parseThreadsUsername(url)
    if (username) {
      const sections: string[] = []
      const account = await this.prisma.account.findFirst({
        where: { userId, threadsUsername: username },
      })
      if (account?.threadsTokenStatus === 'VALID') {
        try {
          const accessToken = this.encryption.decrypt(account.accessToken)
          const recent = await this.threadsClient.listPosts(account.providerAccountId, accessToken, 3)
          const texts = (recent.data ?? [])
            .map((p) => p.text)
            .filter((t): t is string => !!t && t.trim().length > 0)
          if (texts.length) sections.push(`Post terakhir:\n${texts.map((t) => `- ${t}`).join('\n')}`)
        } catch (err) {
          this.logger.warn(`Profile API fetch failed for ${username}: ${(err as Error).message}`)
        }
      }
      if (sections.length === 0) {
        try {
          const scraped = await this.threadsProfile.scrapeProfile(username)
          if (scraped.bio) sections.push(`Bio: ${scraped.bio}`)
          if (scraped.posts.length) {
            sections.push(`Post terakhir:\n${scraped.posts.map((t) => `- ${t}`).join('\n')}`)
          }
        } catch (err) {
          this.logger.warn(`Profile scrape failed for ${username}: ${(err as Error).message}`)
          throw new BadRequestException(
            'Profil publik tidak bisa diambil otomatis saat ini. Coba lagi nanti, atau paste teks post-nya langsung.',
          )
        }
      }
      if (sections.length === 0) {
        throw new BadRequestException(
          'Profil ini tidak punya konten publik yang bisa dianalisis. Paste teks post-nya langsung.',
        )
      }
      return sections.join('\n\n').slice(0, MAX_INPUT_CHARS)
    }

    // Fallback: fetch publik (halaman threads.com ~750KB — cap 2MB, bukan 50KB)
    try {
      const res = await axios.get<string>(url, {
        timeout: 10_000,
        maxContentLength: 2 * 1024 * 1024,
        responseType: 'text',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,text/plain,text/markdown',
        },
      })
      // Ekstraksi bertingkat: meta description/og:description → stripHtml
      const html = res.data ?? ''
      const meta = html.match(
        /<meta[^>]*(?:name="description"|property="og:description")[^>]*content="([^"]{1,500})"/i,
      )
      const text = this.stripHtml(meta ? meta[1] : html)
      if (text.trim().length > 0) {
        return text.slice(0, MAX_INPUT_CHARS)
      }
    } catch (err) {
      this.logger.warn(`Public fetch failed for ${url}: ${(err as Error).message}`)
    }

    throw new BadRequestException(
      'Permalink publik Threads tidak bisa diambil otomatis (login wall / butuh login). Paste teks post-nya langsung.',
    )
  }

  private stripHtml(html: string): string {
    return html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  }

  /** LLM: strengths + recommendations untuk konten Threads. */
  private async summarize(content: string): Promise<string> {
    try {
      const response = await this.llmClient.generate({
        messages: [
          {
            role: 'system',
            content:
              'You are a Threads content strategist. Analyze the reference material and write a concise analysis (max 250 words). Then ALWAYS end your answer with exactly two sections: first "STRENGTHS" (3-5 bullets, each starting with "S: "), then "RECOMMENDATIONS" for Threads posts (3-5 bullets, each starting with "R: ", text-only advice within 500-char posts, no hashtag spam). Do not omit these sections.',
          },
          { role: 'user', content },
        ],
        temperature: 0.4,
        maxTokens: 900,
      })
      return response.content.trim().slice(0, 4_000)
    } catch (err) {
      this.logger.error(`Reference LLM analysis failed: ${(err as Error).message}`)
      throw new HttpException(
        'AI reference analysis failed. Please try again.',
        HttpStatus.SERVICE_UNAVAILABLE,
      )
    }
  }

  /** Retry ketat: hanya output bullet S:/R: (dipakai saat parse pertama 0/0). */
  private async summarizeStrict(priorAnalysis: string): Promise<string> {
    const response = await this.llmClient.generate({
      messages: [
        {
          role: 'system',
          content:
            'Extract strengths and recommendations from the Threads analysis below. OUTPUT ONLY lines, no headers, no prose:\n' +
            'S: <one strength>\nR: <one recommendation>\n' +
            'Give 3-5 of each. Text-only advice within 500-char posts, no hashtag spam.',
        },
        { role: 'user', content: priorAnalysis.slice(0, 3_000) },
      ],
      temperature: 0.2,
      maxTokens: 400,
    })
    return response.content.trim()
  }

  private parseSections(analysis: string): { strengths: string[]; recommendations: string[] } {
    return parseReferenceSections(analysis)
  }
}
