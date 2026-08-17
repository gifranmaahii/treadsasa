import { Injectable } from '@nestjs/common'
import { PROMPT_TEMPLATES } from '../prompts/templates'
import { LLMClientPort } from '../adapters'
import { AiPersonaRepository } from '../ports'
import { toPersonaContext } from '../context'
import { UseCaseError, generateValidatedDrafts } from './llm-drafts.helper'

export interface GenerateFromPersonaInput {
  personaId: string
  topic?: string
  count?: number
}

export interface GenerateFromPersonaResult {
  drafts: string[]
  model: string
  tokensIn: number
  tokensOut: number
  durationMs: number
  personaId: string
}

/** Use case murni: generate draft dari persona (context persona + prompt + LLM). */
@Injectable()
export class GenerateFromPersonaUseCase {
  constructor(
    private readonly personaRepo: AiPersonaRepository,
    private readonly llm: LLMClientPort,
  ) {}

  async execute(input: GenerateFromPersonaInput): Promise<GenerateFromPersonaResult> {
    const persona = await this.personaRepo.findById(input.personaId)
    if (!persona) throw new UseCaseError(404, 'Persona not found')

    const ctx = toPersonaContext(persona)
    const count = input.count ?? 3

    const templates = PROMPT_TEMPLATES.generateFromPersona({
      displayName: ctx.displayName,
      personaType: ctx.personaType || 'other',
      niche: ctx.properties.niche ?? undefined,
      voiceStyle: ctx.properties.voiceStyle ?? undefined,
      bio: ctx.properties.bio ?? undefined,
      language: ctx.properties.language || 'id',
      targetAudience: ctx.properties.targetAudience,
      learningNotes: ctx.learningNotes,
      topic: input.topic,
      count,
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
      drafts: drafts.slice(0, count).map((d) => d.slice(0, 500)),
      model: response.model,
      tokensIn: response.tokensIn,
      tokensOut: response.tokensOut,
      durationMs: response.durationMs,
      personaId: ctx.id,
    }
  }
}
