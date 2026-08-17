import { Test, TestingModule } from '@nestjs/testing'
import { ConfigService } from '@nestjs/config'
import { LLMClient } from './llm.client'

describe('LLMClient (integration)', () => {
  let client: LLMClient

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LLMClient,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string, defaultValue?: string) => {
              const env: Record<string, string> = {
                LLM_API_KEY: 'fw_Q49pLahnbsEEjkSTaMWBCv',
                LLM_BASE_URL: 'https://api.fireworks.ai/inference/v1',
                LLM_MODEL: 'accounts/fireworks/models/deepseek-v4-flash',
                LLM_MAX_TOKENS: '300',
                LLM_TEMPERATURE: '0.8',
              }
              return env[key] ?? defaultValue
            },
          },
        },
      ],
    }).compile()

    client = module.get<LLMClient>(LLMClient)
  })

  it('generates a response from real Fireworks API', async () => {
    const result = await client.generate({
      messages: [
        { role: 'system', content: 'You are a helpful assistant. Reply in one sentence.' },
        { role: 'user', content: 'What is the capital of France?' },
      ],
      maxTokens: 50,
      temperature: 0.5,
    })

    expect(result.content).toBeTruthy()
    expect(result.content.toLowerCase()).toContain('paris')
    expect(result.tokensIn).toBeGreaterThan(0)
    expect(result.tokensOut).toBeGreaterThan(0)
    expect(result.model).toBe('accounts/fireworks/models/deepseek-v4-flash')
    expect(result.durationMs).toBeGreaterThan(0)
  }, 30_000)

  it('generates thread drafts from topic prompt', async () => {
    const result = await client.generate({
      messages: [
        {
          role: 'system',
          content: `You are a social media content strategist specializing in Threads by Meta.
Threads is a text-first conversational platform with a 500-character limit.
Your writing style should be: casual.
Keep posts concise, authentic, and engaging.
Generate exactly 3 variations separated by "---".
Make each variation slightly different in angle or approach.`,
        },
        {
          role: 'user',
          content: `Write a Threads post about: "AI is changing how we work"
Target length: medium characters maximum.

Format your response as exactly 3 variations, each separated by "---".`,
        },
      ],
      maxTokens: 500,
      temperature: 0.8,
    })

    expect(result.content).toBeTruthy()
    expect(result.content.length).toBeGreaterThan(50)
    expect(result.tokensIn).toBeGreaterThan(0)
    expect(result.tokensOut).toBeGreaterThan(0)
  }, 30_000)
})
