import { Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../../../config/database/prisma.service'
import {
  GenerateDraftUseCase,
  GenerateFromPersonaUseCase,
  RefreshTrendingUseCase,
  RewriteDraftUseCase,
  HumanizeDraftUseCase,
} from '../usecases'
import { LlmLogPort } from '../ports'

/**
 * LlmOrchestrator — koordinasi use case + persistensi (draft save, LLM log).
 * TIDAK berisi business logic (hanya orchestration), menggantikan jalur LlmService.
 */
@Injectable()
export class LlmOrchestrator {
  constructor(
    private readonly generateDraftUc: GenerateDraftUseCase,
    private readonly generateFromPersonaUc: GenerateFromPersonaUseCase,
    private readonly refreshTrendingUc: RefreshTrendingUseCase,
    private readonly rewriteUc: RewriteDraftUseCase,
    private readonly humanizeUc: HumanizeDraftUseCase,
    private readonly prisma: PrismaService,
    private readonly llmLog: LlmLogPort,
  ) {}



  async generateDrafts(userId: string, dto: { topic: string; tone?: string; length?: string; context?: string; accountId?: string }) {
    const result = await this.generateDraftUc.execute({
      topic: dto.topic,
      tone: dto.tone,
      length: dto.length,
      context: dto.context,
    })

    const saved = await Promise.all(
      result.drafts.map((text) =>
        this.prisma.draft.create({
          data: {
            userId,
            text,
            tone: dto.tone,
            topic: dto.topic,
            source: 'LLM_GENERATED',
            ...(dto.accountId ? { title: `Generated for ${dto.accountId}` } : {}),
          },
        }),
      ),
    )

    await this.llmLog.create({
      userId,
      prompt: dto.topic,
      generatedText: result.drafts.join('\n---\n'),
      model: result.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      durationMs: result.durationMs,
      tone: dto.tone,
      topic: dto.topic,
      source: 'composer',
    }).catch(() => undefined)

    return {
      drafts: saved.map((d) => ({
        id: d.id,
        text: d.text,
        tone: d.tone,
        topic: d.topic,
        createdAt: d.createdAt,
      })),
      usage: {
        model: result.model,
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
        durationMs: result.durationMs,
      },
    }
  }

  async generateFromPersona(
    userId: string,
    dto: { personaId: string; topic?: string; count?: number; accountId?: string },
  ) {
    // Ownership (IDOR guard, parity v1 personaService.get) + persona asli utk response/metadata
    const persona = await this.prisma.aiPersona.findFirst({
      where: { id: dto.personaId, userId },
      select: { id: true, displayName: true, personaType: true, voiceStyle: true, niche: true },
    })
    if (!persona) throw new NotFoundException('Persona not found')

    const result = await this.generateFromPersonaUc.execute({
      personaId: dto.personaId,
      topic: dto.topic,
      count: dto.count,
    })

    const saved = await Promise.all(
      result.drafts.map((text) =>
        this.prisma.draft.create({
          data: {
            userId,
            text,
            tone: persona.voiceStyle,
            topic: dto.topic ?? persona.niche,
            source: 'LLM_GENERATED',
            ...(dto.accountId ? { title: `Generated for ${dto.accountId}` } : {}),
          },
        }),
      ),
    )

    await this.llmLog.create({
      userId,
      prompt: dto.topic ?? dto.personaId,
      generatedText: result.drafts.join('\n---\n'),
      model: result.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      durationMs: result.durationMs,
      tone: persona.voiceStyle ?? undefined,
      topic: dto.topic ?? persona.niche ?? undefined,
      source: 'ai-persona',
    }).catch(() => undefined)

    return {
      persona: {
        id: persona.id,
        displayName: persona.displayName,
        personaType: persona.personaType,
      },
      drafts: saved.map((d) => ({
        id: d.id,
        text: d.text,
        tone: d.tone,
        topic: d.topic,
        createdAt: d.createdAt,
      })),
      usage: {
        model: result.model,
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
        durationMs: result.durationMs,
      },
    }
  }

  async refreshTrending(personaId: string) {
    return this.refreshTrendingUc.execute(personaId)
  }

  async rewrite(userId: string, text: string, tone: string) {
    const result = await this.rewriteUc.execute({ text, tone })
    await this.llmLog.create({
      userId,
      prompt: text,
      generatedText: result.text,
      model: result.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      durationMs: result.durationMs,
      source: 'composer',
    }).catch(() => undefined)
    return { text: result.text }
  }

  async humanize(userId: string, text: string) {
    const result = await this.humanizeUc.execute({ text })
    await this.llmLog.create({
      userId,
      prompt: text,
      generatedText: result.humanized,
      model: result.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      durationMs: result.durationMs,
      source: 'ai-humanize',
    }).catch(() => undefined)
    return { original: result.original, humanized: result.humanized }
  }

  getTemplates() {
    return {
      tones: ['casual', 'professional', 'witty', 'inspirational', 'educational'],
      lengths: [
        { id: 'short', label: 'Short (< 100 chars)', max: 100 },
        { id: 'medium', label: 'Medium (200-300 chars)', max: 300 },
        { id: 'long', label: 'Long (400-500 chars)', max: 500 },
      ],
    }
  }
}
