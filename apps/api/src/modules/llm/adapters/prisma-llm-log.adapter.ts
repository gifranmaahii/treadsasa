import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../config/database/prisma.service'
import { LlmLogPort } from '../ports'

/** Implementasi LlmLogPort — simpan log generasi LLM (lLMGenerationLog). */
@Injectable()
export class PrismaLlmLogAdapter extends LlmLogPort {
  constructor(private readonly prisma: PrismaService) {
    super()
  }

  async create(input: {
    userId: string
    prompt: string
    generatedText: string
    model: string
    tokensIn: number
    tokensOut: number
    durationMs: number
    tone?: string
    topic?: string
    source: string
  }): Promise<void> {
    await this.prisma.lLMGenerationLog
      .create({
        data: {
          userId: input.userId,
          prompt: input.prompt,
          generatedText: input.generatedText,
          model: input.model,
          tokensIn: input.tokensIn,
          tokensOut: input.tokensOut,
          durationMs: input.durationMs,
          tone: input.tone,
          topic: input.topic,
          source: input.source,
        },
      })
      .catch(() => undefined)
  }
}
