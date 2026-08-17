import { Injectable } from '@nestjs/common'
import { PROMPT_TEMPLATES } from '../prompts/templates'
import { LLMClientPort } from '../adapters'
import { UseCaseError } from './llm-drafts.helper'

export interface RewriteInput {
  text: string
  tone: string
}

export interface RewriteResult {
  text: string
  model: string
  tokensIn: number
  tokensOut: number
  durationMs: number
}

/** Use case murni: rewrite text dgn tone (migrasi dari LlmService.rewrite). */
@Injectable()
export class RewriteDraftUseCase {
  constructor(private readonly llm: LLMClientPort) {}

  async execute(input: RewriteInput): Promise<RewriteResult> {
    const text = input.text?.trim() ?? ''
    if (!text) throw new UseCaseError(400, 'Text is required')
    if (text.length > 500) throw new UseCaseError(400, 'Text exceeds 500 character limit')

    const templates = PROMPT_TEMPLATES.rewrite(text, input.tone)
    const response = await this.llm.generate({
      messages: [
        { role: 'system', content: templates.system },
        { role: 'user', content: templates.user },
      ],
      temperature: 0.7,
      maxTokens: 300,
    })
    return {
      text: response.content.trim().slice(0, 500),
      model: response.model,
      tokensIn: response.tokensIn,
      tokensOut: response.tokensOut,
      durationMs: response.durationMs,
    }
  }
}

export interface HumanizeInput {
  text: string
}

export interface HumanizeResult {
  original: string
  humanized: string
  model: string
  tokensIn: number
  tokensOut: number
  durationMs: number
}

/** Use case murni: humanize text (migrasi dari LlmService.humanize). */
@Injectable()
export class HumanizeDraftUseCase {
  constructor(private readonly llm: LLMClientPort) {}

  async execute(input: HumanizeInput): Promise<HumanizeResult> {
    const text = input.text?.trim() ?? ''
    if (!text) throw new UseCaseError(400, 'Text is required')
    if (text.length > 500) throw new UseCaseError(400, 'Text exceeds 500 character limit')

    const templates = PROMPT_TEMPLATES.humanize(text)
    let response
    try {
      response = await this.llm.generate({
        messages: [
          { role: 'system', content: templates.system },
          { role: 'user', content: templates.user },
        ],
        temperature: 0.9,
        maxTokens: 300,
      })
    } catch {
      throw new UseCaseError(503, 'AI humanize failed. Please try again.')
    }
    return {
      original: text,
      humanized: response.content.trim().slice(0, 500),
      model: response.model,
      tokensIn: response.tokensIn,
      tokensOut: response.tokensOut,
      durationMs: response.durationMs,
    }
  }
}
