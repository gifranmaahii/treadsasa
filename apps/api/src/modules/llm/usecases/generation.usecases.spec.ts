import type { AiPersona } from '@prisma/client'
import { GenerateFromPersonaUseCase } from './generate-from-persona.usecase'
import { RefreshTrendingUseCase } from './refresh-trending.usecase'
import { AiPersonaRepository, TrendingSearchPort } from '../ports'
import type { LLMClientPort } from '../adapters'

function personaRow(): AiPersona {
  return {
    id: 'p1',
    userId: 'u1',
    accountId: 'a1',
    personaType: 'personal',
    displayName: 'Rahadian',
    jobId: null,
    niche: 'produktivitas',
    voiceStyle: 'santai',
    bio: 'Halo',
    language: 'id',
    targetAudience: { geo: 'ID' },
    learningNotes: 'note',
    trendNote: null,
    trendNoteExpiresAt: null,
    goals: [],
    links: [],
    trendingCache: [],
    trendingFetchedAt: null,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as unknown as AiPersona
}

describe('GenerateFromPersonaUseCase', () => {
  const repo = {
    findById: jest.fn(),
  } as unknown as AiPersonaRepository
  const llm = {
    generate: jest.fn().mockResolvedValue({
      content: JSON.stringify(['ini adalah sebuah kalimat panjang yang valid untuk dipakai sebagai draft konten posting', 'ini adalah sebuah kalimat panjang yang valid untuk dipakai sebagai draft konten posting kedua']),
      model: 'm',
      tokensIn: 1,
      tokensOut: 1,
      durationMs: 1,
    }),
  } as unknown as LLMClientPort

  beforeEach(() => jest.clearAllMocks())

  it('generates drafts using persona context', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(personaRow())
    const uc = new GenerateFromPersonaUseCase(repo, llm)
    const res = await uc.execute({ personaId: 'p1', topic: 'AI', count: 2 })
    expect(res.drafts).toHaveLength(2)
    expect(res.personaId).toBe('p1')
    const prompt = (llm.generate as jest.Mock).mock.calls[0][0].messages[0].content as string
    expect(prompt).toContain('Rahadian')
  })

  it('throws 404 when persona missing', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(null)
    const uc = new GenerateFromPersonaUseCase(repo, llm)
    await expect(uc.execute({ personaId: 'nope' })).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe('RefreshTrendingUseCase', () => {
  const repo = {
    findById: jest.fn(),
    update: jest.fn(),
  } as unknown as AiPersonaRepository
  const trending = {
    searchNews: jest.fn().mockResolvedValue([
      { title: 'Berita', url: 'https://x', source: 'detik', publishedAt: null },
    ]),
  } as unknown as TrendingSearchPort

  beforeEach(() => jest.clearAllMocks())

  it('builds query from niche+geo and caches via repo', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(personaRow())
    const uc = new RefreshTrendingUseCase(repo, trending, { enqueueTrending: jest.fn() } as never)
    const items = await uc.execute('p1')
    expect(items).toHaveLength(1)
    expect(trending.searchNews).toHaveBeenCalledWith('produktivitas ID', {
      country: 'ID',
      language: 'id',
      maxResults: 6,
    })
    expect(repo.update).toHaveBeenCalledWith('p1', expect.objectContaining({ trendingFetchedAt: expect.any(Date) }))
  })

  it('throws 404 when persona missing', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(null)
    const uc = new RefreshTrendingUseCase(repo, trending, { enqueueTrending: jest.fn() } as never)
    await expect(uc.execute('nope')).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe('RefreshTrendingUseCase.getForUser (ADR-0015 bugfix: wrapper shape)', () => {
  it('returns TrendingStatus wrapper (not raw array)', async () => {
    const repo = {
      findById: jest.fn().mockResolvedValue({
        userId: 'u1',
        trendingCache: [{ title: 'x', url: 'https://x', source: 's', publishedAt: null }],
        trendingFetchedAt: new Date(),
      }),
    } as unknown as AiPersonaRepository
    const trending = {
      searchNews: jest.fn(),
      isConfigured: true,
      provider: 'tavily',
    } as unknown as TrendingSearchPort
    const uc = new RefreshTrendingUseCase(repo, trending, { enqueueTrending: jest.fn() } as never)
    const res = await uc.getForUser('u1', 'p1')
    expect(Array.isArray(res)).toBe(false)
    expect(res.items).toHaveLength(1)
    expect(res.fresh).toBe(true)
    expect(res.providerConfigured).toBe(true)
    expect(res.provider).toBe('tavily')
    expect(typeof res.ttlHours).toBe('number')
  })

  it('enqueues refresh when stale and returns empty items with fresh=false', async () => {
    const repo = {
      findById: jest.fn().mockResolvedValue({
        userId: 'u1',
        trendingCache: [],
        trendingFetchedAt: new Date(Date.now() - 48 * 3600_000),
      }),
    } as unknown as AiPersonaRepository
    const enqueueTrending = jest.fn().mockResolvedValue(true)
    const trending = {
      searchNews: jest.fn(),
      isConfigured: true,
      provider: 'tavily',
    } as unknown as TrendingSearchPort
    const uc = new RefreshTrendingUseCase(repo, trending, { enqueueTrending } as never)
    const res = await uc.getForUser('u1', 'p1')
    expect(res.fresh).toBe(false)
    expect(res.refreshing).toBe(true)
    expect(enqueueTrending).toHaveBeenCalledWith('p1')
  })
})
