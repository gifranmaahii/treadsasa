import type { AiAutomation, AiPersona, Post, ScheduledPost } from '@prisma/client'
import {
  RefillScheduleUseCase,
  RunSlotUseCase,
} from './schedule-engine.usecases'
import { slotsInHorizon } from '../audience-timing'
import {
  AiAutomationRepository,
  AiAutomationSkipRepository,
  LlmLogPort,
  MediaRepository,
  PostRepository,
  PublishLimitPort,
  QueuePort,
  ScheduledPostRepository,
  type AutomationWithContext,
} from '../ports'
import { LLMClientPort } from '../adapters'

function automationRow(): AiAutomation {
  return {
    id: 'au1',
    userId: 'u1',
    accountId: 'a1',
    personaId: 'p1',
    enabled: true,
    postsPerDay: 1,
    ctaRate: 0,
    bioRate: 0,
    withImages: false,
    preferredTimes: ['07:30'],
    timezone: 'Asia/Jakarta',
    topicsPool: null,
    lastRunAt: null,
    nextRunAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as AiAutomation
}

function ctx(): AutomationWithContext {
  return {
    automation: automationRow(),
    persona: {
      id: 'p1',
      displayName: 'Rahadian',
      personaType: 'personal',
      niche: 'produktivitas',
      voiceStyle: null,
      bio: null,
      language: 'id',
      targetAudience: null,
      learningNotes: null,
      goals: [],
      links: [],
      trendNote: null,
      trendNoteExpiresAt: null,
    } as unknown as AiPersona,
    account: {
      userId: 'u1',
      providerAccountId: 'threads-1',
      accessToken: 'enc',
      threadsTokenStatus: 'VALID',
    },
  }
}

function deps() {
  const automationRepo = {
    findByIdWithContext: jest.fn(),
    updateLastRunAt: jest.fn(),
  } as unknown as AiAutomationRepository
  const scheduledPostRepo = {
    slotTaken: jest.fn().mockResolvedValue([]),
    findBySlotMinute: jest.fn().mockResolvedValue(null),
    create: jest.fn(),
    setJobId: jest.fn(),
  } as unknown as ScheduledPostRepository
  const skipRepo = {
    listByAutomation: jest.fn().mockResolvedValue([]),
    deleteOlderThan: jest.fn().mockResolvedValue(0),
  } as unknown as AiAutomationSkipRepository
  const postRepo = {
    create: jest.fn(),
    findLastSuccessful: jest.fn().mockResolvedValue(undefined),
    recentCtaCount: jest.fn().mockResolvedValue(0),
    delete: jest.fn(),
  } as unknown as PostRepository
  const mediaRepo = {
    pickUnusedPersonaImage: jest.fn().mockResolvedValue(null),
    attachToPost: jest.fn(),
  } as unknown as MediaRepository
  const queue = {
    enqueuePublish: jest.fn(),
    enqueueRunSlot: jest.fn(),
    enqueueRefill: jest.fn().mockResolvedValue(undefined),
    cancelJobs: jest.fn().mockResolvedValue(0),
    removePublishJob: jest.fn(),
  } as unknown as QueuePort
  const llm = {
    generate: jest.fn().mockResolvedValue({
      content: 'ini adalah sebuah kalimat panjang yang valid untuk dipakai sebagai draft konten posting',
      model: 'm',
      tokensIn: 1,
      tokensOut: 1,
      durationMs: 1,
    }),
  } as unknown as LLMClientPort
  const publishLimit = {
    getRemaining: jest.fn().mockResolvedValue({ remaining: 10 }),
  } as unknown as PublishLimitPort
  const llmLog = { create: jest.fn().mockResolvedValue(undefined) } as unknown as LlmLogPort
  return {
    automationRepo,
    scheduledPostRepo,
    skipRepo,
    postRepo,
    mediaRepo,
    queue,
    llm,
    publishLimit,
    llmLog,
  }
}

describe('RefillScheduleUseCase', () => {
  it('generates post for missing slot and enqueues run-slot safety net', async () => {
    const d = deps()
    ;(d.automationRepo.findByIdWithContext as jest.Mock).mockResolvedValue(ctx())
    ;(d.postRepo.create as jest.Mock).mockResolvedValue({
      id: 'post1',
      accountId: 'a1',
      userId: 'u1',
      text: 'x',
      mediaUrls: [],
      status: 'SCHEDULED',
    } as unknown as Post)
    ;(d.scheduledPostRepo.create as jest.Mock).mockResolvedValue({
      id: 'sp1',
      scheduledAt: new Date('2026-08-12T00:30:00.000Z'),
    } as ScheduledPost)

    const uc = new RefillScheduleUseCase(
      d.automationRepo,
      d.scheduledPostRepo,
      d.skipRepo,
      d.postRepo,
      d.mediaRepo,
      d.queue,
      d.llm,
      d.publishLimit,
      d.llmLog,
    )
    const res = await uc.execute({ userId: 'u1', automationId: 'au1' })
    expect(d.postRepo.create).toHaveBeenCalled()
    expect(d.queue.enqueueRunSlot).toHaveBeenCalled()
    expect(d.automationRepo.updateLastRunAt).toHaveBeenCalledWith('au1')
    expect(res.generated).toBeGreaterThanOrEqual(0)
  })

  it('returns skipped when slot already taken (anti-double-post dedupe)', async () => {
    const d = deps()
    ;(d.automationRepo.findByIdWithContext as jest.Mock).mockResolvedValue(ctx())
    // Semua slot horizon (00:30 UTC / 07:30 WIB) dianggap taken → 0 generate
    const horizonSlots = slotsInHorizon(['07:30'], 'Asia/Jakarta', 3)
    const taken = horizonSlots.map((s) => Math.round(s.runAt.getTime() / 60_000))
    ;(d.scheduledPostRepo.slotTaken as jest.Mock).mockResolvedValue(taken)
    const uc = new RefillScheduleUseCase(
      d.automationRepo,
      d.scheduledPostRepo,
      d.skipRepo,
      d.postRepo,
      d.mediaRepo,
      d.queue,
      d.llm,
      d.publishLimit,
      d.llmLog,
    )
    const res = await uc.execute({ userId: 'u1', automationId: 'au1' })
    expect(d.postRepo.create).not.toHaveBeenCalled()
    expect(res.generated).toBe(0)
  })
})

describe('RunSlotUseCase', () => {
  it('skips obsolete slot (config changed)', async () => {
    const d = deps()
    ;(d.automationRepo.findByIdWithContext as jest.Mock).mockResolvedValue(ctx())
    const uc = new RunSlotUseCase(
      d.automationRepo,
      d.scheduledPostRepo,
      d.skipRepo,
      d.postRepo,
      d.mediaRepo,
      d.queue,
      d.llm,
      d.publishLimit,
      d.llmLog,
    )
    // slot 12:00 UTC = 19:00 WIB — tidak ada di preferredTimes [07:30]
    const res = await uc.execute({
      userId: 'u1',
      automationId: 'au1',
      slotTime: '2026-08-12T12:00:00.000Z',
      slotIndex: 1,
    })
    expect(res).toEqual({ skipped: 'slot_obsolete' })
  })

  it('skips slot that already has a post', async () => {
    const d = deps()
    ;(d.automationRepo.findByIdWithContext as jest.Mock).mockResolvedValue(ctx())
    ;(d.scheduledPostRepo.findBySlotMinute as jest.Mock).mockResolvedValue({
      id: 'sp1',
    } as ScheduledPost)
    const uc = new RunSlotUseCase(
      d.automationRepo,
      d.scheduledPostRepo,
      d.skipRepo,
      d.postRepo,
      d.mediaRepo,
      d.queue,
      d.llm,
      d.publishLimit,
      d.llmLog,
    )
    const res = await uc.execute({
      userId: 'u1',
      automationId: 'au1',
      slotTime: '2026-08-12T00:30:00.000Z',
      slotIndex: 0,
    })
    expect(res).toEqual({ skipped: 'already_scheduled' })
  })
})
