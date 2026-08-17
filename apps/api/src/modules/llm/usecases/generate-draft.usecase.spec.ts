import { GenerateDraftUseCase } from './generate-draft.usecase'
import { UseCaseError, parseDrafts } from './llm-drafts.helper'
import type { LLMClientPort } from '../adapters'

function llmMock(content: string): LLMClientPort {
  return {
    generate: jest.fn().mockResolvedValue({
      content,
      model: 'mock',
      tokensIn: 10,
      tokensOut: 20,
      durationMs: 5,
    }),
  } as unknown as LLMClientPort
}

describe('GenerateDraftUseCase', () => {
  it('generates drafts from topic', async () => {
    const uc = new GenerateDraftUseCase(
      llmMock(JSON.stringify(['ini adalah sebuah kalimat panjang yang valid untuk dipakai sebagai draft konten posting', 'ini adalah sebuah kalimat panjang yang valid untuk dipakai sebagai draft konten posting dua'])),
    )
    const res = await uc.execute({ topic: 'produktivitas' })
    expect(res.drafts).toEqual(['ini adalah sebuah kalimat panjang yang valid untuk dipakai sebagai draft konten posting', 'ini adalah sebuah kalimat panjang yang valid untuk dipakai sebagai draft konten posting dua'])
    expect(res.model).toBe('mock')
  })

  it('rejects empty/too-long topic with 400', async () => {
    const uc = new GenerateDraftUseCase(llmMock('x'))
    await expect(uc.execute({ topic: '  ' })).rejects.toMatchObject({ statusCode: 400 })
    await expect(uc.execute({ topic: 'x'.repeat(1001) })).rejects.toMatchObject({ statusCode: 400 })
  })

  it('rejects invalid tone with 400', async () => {
    const uc = new GenerateDraftUseCase(llmMock('x'))
    await expect(uc.execute({ topic: 'ok', tone: 'angry' })).rejects.toMatchObject({
      statusCode: 400,
    })
  })

  it('retries when output format invalid, then throws 503', async () => {
    const llm = {
      generate: jest.fn().mockResolvedValue({ content: 'x', model: 'm', tokensIn: 1, tokensOut: 1, durationMs: 1 }),
    } as unknown as LLMClientPort
    const uc = new GenerateDraftUseCase(llm)
    await expect(uc.execute({ topic: 'x' })).rejects.toBeInstanceOf(UseCaseError)
    expect(llm.generate).toHaveBeenCalledTimes(3)
  })
})

describe('parseDrafts', () => {
  it('extracts from JSON array/object and filters short parts', () => {
    const long = 'ini adalah sebuah kalimat panjang yang valid untuk dipakai sebagai draft konten posting'
    expect(parseDrafts(JSON.stringify(['pendek', long]))).toEqual([long])
    expect(parseDrafts(`{"posts":["${long}"]}`)).toEqual([long])
    expect(parseDrafts('pendek')).toEqual([])
  })

  it('falls back to --- separator for plain-text output', () => {
    const a = 'ini draft pertama yang cukup panjang isinya ya kawan semua'
    const b = 'ini draft kedua yang juga panjang isinya lengkap sekali ya'
    expect(parseDrafts(`${a}\n---\n${b}`)).toEqual([a, b])
  })
})
