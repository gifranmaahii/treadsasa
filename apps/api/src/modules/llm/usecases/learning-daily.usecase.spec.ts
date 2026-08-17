import type { AiLearningRun, AiPersona, Post } from '@prisma/client'
import { LearningDailyUseCase } from './learning-daily.usecase'
import {
  AccountRepository,
  AiAutomationRepository,
  AiLearningRunRepository,
  AiPersonaRepository,
  LlmLogPort,
  PostRepository,
  QueuePort,
} from '../ports'
import { LLMClientPort } from '../adapters'

function deps() {
  const accountRepo = { findOwned: jest.fn().mockResolvedValue(true) } as unknown as AccountRepository
  const automationRepo = {
    findForAccount: jest.fn().mockResolvedValue({ id: 'au1', timezone: 'Asia/Jakarta', enabled: true }),
  } as unknown as AiAutomationRepository
  const personaRepo = {
    findActiveByAccount: jest.fn().mockResolvedValue({
      id: 'p1',
      userId: 'u1',
      learningNotes: null,
    } as unknown as AiPersona),
    update: jest.fn().mockResolvedValue({}),
  } as unknown as AiPersonaRepository
  const postRepo = {
    findPublishedWithMetrics: jest.fn(),
  } as unknown as PostRepository
  const learningRunRepo = {
    create: jest.fn().mockResolvedValue({ id: 'lr1' } as unknown as AiLearningRun),
  } as unknown as AiLearningRunRepository
  const llm = {
    generate: jest.fn().mockResolvedValue({
      content: JSON.stringify({
        per_post: [{ id: 'p1', vs_baseline: 'ABOVE', views: 200, engagement_rate: 0.05, possible_reason: 'hook kuat' }],
        patterns: ['topik menarik bekerja'],
        actions: ['lanjutkan format ini'],
      }),
      model: 'm',
      tokensIn: 1,
      tokensOut: 1,
      durationMs: 1,
    }),
  } as unknown as LLMClientPort
  const queue = { enqueueLearning: jest.fn().mockResolvedValue('job') } as unknown as QueuePort
  const llmLog = { create: jest.fn().mockResolvedValue(undefined) } as unknown as LlmLogPort
  return { accountRepo, automationRepo, personaRepo, postRepo, learningRunRepo, llm, queue, llmLog }
}

interface PostMetricLike {
  id: string
  text: string
  publishedAt: Date | null
  views: number
  likes: number
  replies: number
  reposts: number
  quotes: number
  engagement: number
}

function postRow(overrides: Partial<PostMetricLike> = {}): PostMetricLike {
  return {
    id: 'post1',
    text: 'ini sebuah post percobaan yang cukup panjang untuk diukur',
    publishedAt: new Date('2026-08-09T00:00:00.000Z'),
    views: 100,
    likes: 10,
    replies: 2,
    reposts: 1,
    quotes: 1,
    engagement: 14,
    ...overrides,
  }
}

describe('LearningDailyUseCase', () => {
  function uc(d: ReturnType<typeof deps>) {
    return new LearningDailyUseCase(
      d.accountRepo,
      d.automationRepo,
      d.personaRepo,
      d.postRepo,
      d.learningRunRepo,
      d.llm,
      d.queue,
      d.llmLog,
    )
  }

  beforeEach(() => jest.clearAllMocks())

  it('classifies posts vs baseline and persists learning run + notes', async () => {
    const d = deps()
    ;(d.postRepo.findPublishedWithMetrics as jest.Mock).mockResolvedValue([
      postRow({ id: 'high', views: 300, engagement: 30 }),
      postRow({ id: 'low', views: 20, engagement: 1 }),
    ])
    const result = await uc(d).execute({ accountId: 'a1' })

    expect(result).toMatchObject({ success: true, postCount: 2 })
    expect(d.learningRunRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'a1', personaId: 'p1' }),
    )
    // notes di-append (existing null → "- <insights>")
    expect(d.personaRepo.update).toHaveBeenCalledWith('p1', expect.objectContaining({ learningNotes: expect.stringContaining('- [ABOVE]') }))
    expect(d.queue.enqueueLearning).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'a1' }),
      expect.any(Number),
    )
  })

  it('skips when no published posts in window (no_posts) — still self-schedules', async () => {
    const d = deps()
    ;(d.postRepo.findPublishedWithMetrics as jest.Mock).mockResolvedValue([])
    const result = await uc(d).execute({ accountId: 'a1' })
    expect(result).toEqual({ skipped: 'no_posts' })
    expect(d.queue.enqueueLearning).toHaveBeenCalled()
    expect(d.learningRunRepo.create).not.toHaveBeenCalled()
  })

  it('caps learningNotes at 2000 via summarize when merged exceeds cap', async () => {
    const d = deps()
    ;(d.personaRepo.findActiveByAccount as jest.Mock).mockResolvedValue({
      id: 'p1',
      userId: 'u1',
      learningNotes: 'x'.repeat(1950),
    } as unknown as AiPersona)
    ;(d.postRepo.findPublishedWithMetrics as jest.Mock).mockResolvedValue([postRow()])
    // LLM summarize dipanggil utk ringkas (bukan fallback) — mock panjang → clip
    ;(d.llm.generate as jest.Mock).mockResolvedValue({
      content: '## Fakta stabil\nringkasan singkat yang jelas',
      model: 'm',
      tokensIn: 1,
      tokensOut: 1,
      durationMs: 1,
    })
    const result = await uc(d).execute({ accountId: 'a1' })
    expect(result).toMatchObject({ success: true })
    const notes = (d.personaRepo.update as jest.Mock).mock.calls[0][1].learningNotes as string
    expect(notes.length).toBeLessThanOrEqual(2000)
    expect(notes).toContain('## Fakta stabil')
  })

  it('falls back to clip when summarize fails', async () => {
    const d = deps()
    ;(d.personaRepo.findActiveByAccount as jest.Mock).mockResolvedValue({
      id: 'p1',
      userId: 'u1',
      learningNotes: 'y'.repeat(1950),
    } as unknown as AiPersona)
    ;(d.postRepo.findPublishedWithMetrics as jest.Mock).mockResolvedValue([postRow()])
    ;(d.llm.generate as jest.Mock)
      .mockResolvedValueOnce({
        content: JSON.stringify({ patterns: ['x'], per_post: [], actions: [] }),
        model: 'm',
        tokensIn: 1,
        tokensOut: 1,
        durationMs: 1,
      })
      .mockRejectedValueOnce(new Error('boom'))
    const result = await uc(d).execute({ accountId: 'a1' })
    expect(result).toMatchObject({ success: true })
    const notes = (d.personaRepo.update as jest.Mock).mock.calls[0][1].learningNotes as string
    expect(notes.length).toBeLessThanOrEqual(2000)
  })

  it('strips prompt-echo in summarize output', async () => {
    const d = deps()
    ;(d.personaRepo.findActiveByAccount as jest.Mock).mockResolvedValue({
      id: 'p1',
      userId: 'u1',
      learningNotes: 'z'.repeat(1990),
    } as unknown as AiPersona)
    ;(d.postRepo.findPublishedWithMetrics as jest.Mock).mockResolvedValue([postRow()])
    ;(d.llm.generate as jest.Mock)
      .mockResolvedValueOnce({
        content: JSON.stringify({ patterns: ['x'], per_post: [], actions: [] }),
        model: 'm',
        tokensIn: 1,
        tokensOut: 1,
        durationMs: 1,
      })
      .mockResolvedValueOnce({
        content: 'draft awal yang mengulang instruksi\n## Fakta stabil\nfakta bagus dan jelas\nWe need to expand this',
        model: 'm',
        tokensIn: 1,
        tokensOut: 1,
        durationMs: 1,
      })
    await uc(d).execute({ accountId: 'a1' })
    const notes = (d.personaRepo.update as jest.Mock).mock.calls[0][1].learningNotes as string
    // summarize path terpakai (bukan merged mentah 1990+z): hasil pendek & bersih dari echo
    expect(notes.length).toBeLessThan(1990)
    expect(notes).toContain('## Fakta stabil')
    expect(notes).not.toContain('We need to')
    expect(notes).not.toMatch(/^draft awal/im)
  })
})
