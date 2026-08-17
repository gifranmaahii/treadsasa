import type { AiAutomation, AiPersona, Post, ScheduledPost } from '@prisma/client'
import { UpsertAutomationUseCase } from './upsert-automation.usecase'
import { CancelAutomationUseCase } from './cancel-automation.usecase'
import {
  AccountRepository,
  AiAutomationRepository,
  AiPersonaRepository,
  PostRepository,
  QueuePort,
  ScheduledPostRepository,
} from '../ports'

function automationRow(overrides: Partial<AiAutomation> = {}): AiAutomation {
  return {
    id: 'au1',
    userId: 'u1',
    accountId: 'a1',
    personaId: 'p1',
    enabled: true,
    postsPerDay: 2,
    ctaRate: 20,
    bioRate: 20,
    withImages: false,
    preferredTimes: ['07:30'],
    timezone: 'Asia/Jakarta',
    topicsPool: null,
    lastRunAt: null,
    nextRunAt: new Date('2026-08-10'),
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as AiAutomation
}

function personaRow(): AiPersona {
  return {
    id: 'p1',
    userId: 'u1',
    accountId: 'a1',
    personaType: 'personal',
    displayName: 'Rahadian',
    jobId: null,
    niche: 'produktivitas',
    voiceStyle: null,
    bio: null,
    language: 'id',
    targetAudience: null,
    learningNotes: null,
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

describe('UpsertAutomationUseCase', () => {
  const automationRepo = {
    findForAccount: jest.fn(),
    upsert: jest.fn(),
    upsertWithLock: jest.fn(),
  } as unknown as AiAutomationRepository
  const accountRepo = {
    findOwned: jest.fn().mockResolvedValue(true),
  } as unknown as AccountRepository
  const personaRepo = {
    findByUserId: jest.fn(),
  } as unknown as AiPersonaRepository
  const schedRepo = {
    listPending: jest.fn().mockResolvedValue([]),
    markJobComplete: jest.fn(),
    delete: jest.fn(),
  } as unknown as ScheduledPostRepository
  const postRepo = {
    findById: jest.fn(),
    upsertStatus: jest.fn(),
  } as unknown as PostRepository
  const queue = {
    cancelJobs: jest.fn().mockResolvedValue(0),
    enqueueRefill: jest.fn(),
    removePublishJob: jest.fn(),
  } as unknown as QueuePort

  const uc = new UpsertAutomationUseCase(
    accountRepo,
    automationRepo,
    personaRepo,
    schedRepo,
    postRepo,
    queue,
  )

  beforeEach(() => jest.clearAllMocks())

  it('validates preset ctaRate/bioRate and postsPerDay bounds', async () => {
    await expect(
      uc.execute({ userId: 'u1', accountId: 'a1', ctaRate: 33 }),
    ).rejects.toMatchObject({ statusCode: 400 })
    await expect(
      uc.execute({ userId: 'u1', accountId: 'a1', postsPerDay: 11 }),
    ).rejects.toMatchObject({ statusCode: 400 })
  })

  it('creates new automation and enqueues refill when enabled', async () => {
    (automationRepo.findForAccount as jest.Mock).mockResolvedValue(null)
    ;(personaRepo.findByUserId as jest.Mock).mockResolvedValue([personaRow()])
    ;(automationRepo.upsertWithLock as jest.Mock).mockResolvedValue({
      existing: null,
      saved: automationRow(),
    })

    await uc.execute({ userId: 'u1', accountId: 'a1', enabled: true, personaId: 'p1', postsPerDay: 2 })

    expect(automationRepo.upsertWithLock).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'a1', enabled: true, postsPerDay: 2 }),
    )
    expect(queue.enqueueRefill).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'a1' }),
    )
  })

  it('cancels jobs + obsolete scheduled when schedule changed', async () => {
    (automationRepo.findForAccount as jest.Mock).mockResolvedValue(automationRow())
    ;(personaRepo.findByUserId as jest.Mock).mockResolvedValue([personaRow()])
    ;(automationRepo.upsertWithLock as jest.Mock).mockResolvedValue({
      existing: automationRow(),
      saved: automationRow({ preferredTimes: ['08:00'], postsPerDay: 1 }),
    })
    const sp = { id: 'sp1', postId: 'post1', scheduledAt: new Date('2026-08-11T00:30:00.000Z') } as ScheduledPost
    ;(schedRepo.listPending as jest.Mock).mockResolvedValue([sp])
    ;(postRepo.findById as jest.Mock).mockResolvedValue({ id: 'post1', automationId: 'au1' } as Post)

    await uc.execute({
      userId: 'u1',
      accountId: 'a1',
      enabled: true,
      preferredTimes: ['08:00'],
      postsPerDay: 1,
    })

    expect(queue.cancelJobs).toHaveBeenCalledWith('a1')
    // slot 00:30 tidak cocok jadwal [08:00] → DRAFT + CANCELLED + publish job dihapus
    expect(postRepo.upsertStatus).toHaveBeenCalledWith('post1', 'DRAFT')
    expect(schedRepo.markJobComplete).toHaveBeenCalledWith('sp1', 'CANCELLED')
    expect(queue.removePublishJob).toHaveBeenCalledWith('post1')
  })

  it('disables automation → cancels jobs + auto posts', async () => {
    (automationRepo.findForAccount as jest.Mock).mockResolvedValue(automationRow())
    ;(personaRepo.findByUserId as jest.Mock).mockResolvedValue([personaRow()])
    ;(automationRepo.upsertWithLock as jest.Mock).mockResolvedValue({
      existing: automationRow(),
      saved: automationRow({ enabled: false, nextRunAt: null }),
    })
    const sp = { id: 'sp2', postId: 'post2', scheduledAt: new Date('2026-08-11T00:30:00.000Z') } as ScheduledPost
    ;(schedRepo.listPending as jest.Mock).mockResolvedValue([sp])
    ;(postRepo.findById as jest.Mock).mockResolvedValue({ id: 'post2', automationId: 'au1' } as Post)

    await uc.execute({ userId: 'u1', accountId: 'a1', enabled: false })

    expect(queue.cancelJobs).toHaveBeenCalledWith('a1')
    expect(postRepo.upsertStatus).toHaveBeenCalledWith('post2', 'DRAFT')
    expect(schedRepo.delete).toHaveBeenCalledWith('sp2')
  })
})

describe('CancelAutomationUseCase', () => {
  it('cancels jobs for owned account', async () => {
    const queue = { cancelJobs: jest.fn().mockResolvedValue(3) } as unknown as QueuePort
    const accountRepo = { findOwned: jest.fn().mockResolvedValue(true) } as unknown as AccountRepository
    const uc = new CancelAutomationUseCase(accountRepo, queue)
    await expect(uc.execute('u1', 'a1')).resolves.toEqual({ cancelledJobs: 3 })
  })

  it('rejects cancel for unowned account', async () => {
    const queue = { cancelJobs: jest.fn() } as unknown as QueuePort
    const accountRepo = { findOwned: jest.fn().mockResolvedValue(false) } as unknown as AccountRepository
    const uc = new CancelAutomationUseCase(accountRepo, queue)
    await expect(uc.execute('u1', 'a1')).rejects.toMatchObject({ statusCode: 404 })
  })
})
