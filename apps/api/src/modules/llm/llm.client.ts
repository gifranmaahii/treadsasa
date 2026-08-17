import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios, { AxiosInstance } from 'axios'

export interface LLMRequest {
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  maxTokens?: number
  temperature?: number
}

export interface LLMResponse {
  content: string
  tokensIn: number
  tokensOut: number
  model: string
  durationMs: number
}

@Injectable()
export class LLMClient {
  private readonly logger = new Logger(LLMClient.name)
  private readonly client: AxiosInstance
  private readonly model: string
  private readonly maxTokens: number
  private readonly temperature: number

  constructor(private config: ConfigService) {
    this.client = axios.create({
      baseURL: config.get<string>('LLM_BASE_URL', 'https://api.openai.com/v1'),
      headers: {
        Authorization: `Bearer ${config.get<string>('LLM_API_KEY')}`,
        'Content-Type': 'application/json',
      },
      timeout: 30_000,
    })
    this.model = config.get<string>('LLM_MODEL', 'gpt-4o')
    this.maxTokens = config.get<number>('LLM_MAX_TOKENS', 300)
    this.temperature = config.get<number>('LLM_TEMPERATURE', 0.8)
  }

  async generate(request: LLMRequest): Promise<LLMResponse> {
    const start = Date.now()

    try {
      const response = await this.client.post('/chat/completions', {
        model: this.model,
        messages: request.messages,
        max_tokens: request.maxTokens ?? this.maxTokens,
        temperature: request.temperature ?? this.temperature,
      })

      return {
        content: response.data.choices[0].message.content,
        tokensIn: response.data.usage?.prompt_tokens ?? 0,
        tokensOut: response.data.usage?.completion_tokens ?? 0,
        model: this.model,
        durationMs: Date.now() - start,
      }
    } catch (err: any) {
      this.logger.error(
        `LLM API error: ${err.response?.status} ${err.message}`,
      )
      throw new Error(
        `LLM generation failed: ${err.response?.data?.error?.message || err.message}`,
      )
    }
  }
}
