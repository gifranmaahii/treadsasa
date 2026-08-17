import { Injectable } from '@nestjs/common'
import { PROMPT_TEMPLATES } from '../prompts/templates'
import { LLMClientPort } from '../adapters'
import { UseCaseError, generateValidatedDrafts } from './llm-drafts.helper'

export interface GenerateDraftInput {
  topic: string
  tone?: string
  length?: string
  context?: string
}

export interface GenerateDraftResult {
  drafts: string[]
  model: string
  tokensIn: number
  tokensOut: number
  durationMs: number
}

const VALID_TONES = ['casual', 'professional', 'witty', 'inspirational', 'educational']

/** Use case murni: generate draft dari topik bebas (tanpa persona). */
@Injectable()
export class GenerateDraftUseCase {
  constructor(private readonly llm: LLMClientPort) {}

  async execute(input: GenerateDraftInput): Promise<GenerateDraftResult> {
    const topic = input.topic?.trim() ?? ''
    if (!topic) throw new UseCaseError(400, 'Topic is required')
    if (topic.length > 1000) throw new UseCaseError(400, 'Topic is too long (max 1000 chars)')

    const tone = input.tone || 'casual'
    if (!VALID_TONES.includes(tone)) {
      throw new UseCaseError(400, `Invalid tone. Must be one of: ${VALID_TONES.join(', ')}`)
    }

    const templates = PROMPT_TEMPLATES.generatePost({
      topic,
      tone,
      length: input.length || 'medium',
      context: input.context,
    })

    const { response, drafts } = await generateValidatedDrafts(
      this.llm,
      [
        { role: 'system', content: templates.system },
        { role: 'user', content: templates.user },
      ],
      { temperature: 0.6, maxTokens: 700, failMessage: 'AI content generation failed. Please try again.' },
    )

    return {
      drafts: drafts.map((d) => d.slice(0, 500)),
      model: response.model,
      tokensIn: response.tokensIn,
      tokensOut: response.tokensOut,
      durationMs: response.durationMs,
    }
  }
}
