import { CtaReplyUseCase } from './cta-reply.usecase'
import type { LLMClientPort } from '../adapters'

function ctx(overrides: Partial<{ ctaStyle: string | null; ctaLink: unknown; text: string }> = {}) {
  return {
    post: {
      text: 'post utama tentang kopi',
      ctaStyle: null,
      ctaLink: { title: 'Produk X', url: 'https://x.com/p', type: 'affiliate' },
      automationId: 'au1',
      ...overrides,
    },
    persona: { language: 'id' },
  }
}

describe('CtaReplyUseCase (ADR-0012)', () => {
  it('generates reply for affiliate link WITHOUT hashtag (Threads no-topic)', async () => {
    const llm = {
      generate: jest.fn().mockResolvedValue({
        content: 'Cek produk X di sini: https://x.com/p',
        model: 'm',
        tokensIn: 1,
        tokensOut: 1,
        durationMs: 1,
      }),
    } as unknown as LLMClientPort
    const uc = new CtaReplyUseCase(llm)
    const text = await uc.generate(ctx())
    expect(text).not.toContain('#')
    // prompt TIDAK memuat instruksi hashtag/disclosure
    const prompt = (llm.generate as jest.Mock).mock.calls[0][0].messages[0].content as string
    expect(prompt).not.toContain('hashtag')
    expect(prompt).not.toContain('#affiliate')
  })

  it('uses NO hashtag for sponsor links either', async () => {
    const llm = {
      generate: jest.fn().mockResolvedValue({ content: 'x', model: 'm', tokensIn: 0, tokensOut: 0, durationMs: 0 }),
    } as unknown as LLMClientPort
    const uc = new CtaReplyUseCase(llm)
    await uc.generate(ctx({ ctaLink: { title: 'S', url: 'https://s', type: 'sponsor' } }))
    const prompt = (llm.generate as jest.Mock).mock.calls[0][0].messages[0].content as string
    expect(prompt).not.toContain('#')
  })

  it('no hashtag for own links or bio CTA', async () => {
    const llm = {
      generate: jest.fn().mockResolvedValue({ content: 'x', model: 'm', tokensIn: 0, tokensOut: 0, durationMs: 0 }),
    } as unknown as LLMClientPort
    const uc = new CtaReplyUseCase(llm)
    await uc.generate(ctx({ ctaLink: { title: 'O', url: 'https://o', type: 'own' } }))
    let prompt = (llm.generate as jest.Mock).mock.calls[0][0].messages[0].content as string
    expect(prompt).not.toContain('#affiliate')
    expect(prompt).not.toContain('#sponsor')

    await uc.generate(ctx({ ctaStyle: 'bio', ctaLink: { title: 'B', type: 'bio' } }))
    prompt = (llm.generate as jest.Mock).mock.calls[1][0].messages[0].content as string
    expect(prompt).toContain('cek link di bio')
  })

  it('falls back to template when LLM fails (bio & reply) — tanpa hashtag', async () => {
    const llm = {
      generate: jest.fn().mockRejectedValue(new Error('llm down')),
    } as unknown as LLMClientPort
    const uc = new CtaReplyUseCase(llm)
    const reply = await uc.generate(ctx())
    expect(reply).toBe('Baca selengkapnya di sini: https://x.com/p')
    expect(reply).not.toContain('#')

    const bio = await uc.generate(ctx({ ctaStyle: 'bio', ctaLink: { title: 'B', type: 'bio' } }))
    expect(bio).toContain('cek link di bio')
  })
})
