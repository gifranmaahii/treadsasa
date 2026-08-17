import { AnalyticsUseCase } from './analytics.usecase'
import {
  AccountRepository,
  PostRepository,
  QueuePort,
} from '../../llm/ports'
import { AnalyticsInsightsPort, AnalyticsSnapshotRepository } from '../ports'

function deps() {
  const accountRepo = {
    findWithToken: jest.fn().mockResolvedValue({
      userId: 'u1',
      providerAccountId: 'p1',
      accessToken: 'enc',
      threadsTokenStatus: 'VALID',
    }),
    updateFollowerCount: jest.fn(),
    markTokenExpired: jest.fn(),
  } as unknown as AccountRepository
  const snapshotRepo = {
    count: jest.fn().mockResolvedValue(5),
    findPreviousBefore: jest.fn().mockResolvedValue({ followersCount: 100 }),
    upsert: jest.fn().mockResolvedValue({}),
    findLatest: jest.fn(),
    findRange: jest.fn(),
  } as unknown as AnalyticsSnapshotRepository
  const insights = {
    getAccountInsights: jest.fn().mockResolvedValue({
      data: [
        { name: 'views', values: [{ value: 120 }, { value: 80 }] },
        { name: 'followers_count', total_value: { value: 110 } },
        { name: 'likes', total_value: { value: 5 } },
      ],
    }),
    listPosts: jest.fn().mockResolvedValue({ data: [] }),
    getPostInsights: jest.fn(),
  } as unknown as AnalyticsInsightsPort
  const postRepo = {
    upsertThreadPost: jest.fn(),
    findPublishedSinceIds: jest.fn().mockResolvedValue([]),
    findById: jest.fn(),
    upsertPostAnalytics: jest.fn(),
  } as unknown as PostRepository
  const queue = {
    enqueueAnalyticsPost: jest.fn().mockResolvedValue(undefined),
  } as unknown as QueuePort
  return { accountRepo, snapshotRepo, insights, postRepo, queue }
}

describe('AnalyticsUseCase (ADR-0013)', () => {
  it('upserts daily snapshot with followersDelta from previous', async () => {
    const d = deps()
    const uc = new AnalyticsUseCase(d.accountRepo, d.snapshotRepo, d.insights, d.postRepo, d.queue)
    const res = await uc.runDaily({ accountId: 'a1' })
    expect(res).toEqual({ success: true })
    // snapshots count 5 → tidak backfill
    expect(d.snapshotRepo.count).toHaveBeenCalledWith('a1')
    // upsert yesterday dgn delta 10
    const upsertCall = (d.snapshotRepo.upsert as jest.Mock).mock.calls[0]
    expect(upsertCall[0]).toBe('a1')
    expect(upsertCall[2].followersDelta).toBe(10)
    expect(d.accountRepo.updateFollowerCount).toHaveBeenCalledWith('a1', 110)
  })

  it('performs 90-day backfill when no snapshots exist', async () => {
    const d = deps()
    ;(d.snapshotRepo.count as jest.Mock).mockResolvedValue(0)
    const uc = new AnalyticsUseCase(d.accountRepo, d.snapshotRepo, d.insights, d.postRepo, d.queue)
    await uc.runDaily({ accountId: 'a1' })
    // getAccountInsights dipanggil minimal 2× (backfill + daily)
    expect(d.insights.getAccountInsights).toHaveBeenCalledTimes(2)
    expect(d.snapshotRepo.upsert).toHaveBeenCalled()
  })

  it('skips when account invalid or token expired', async () => {
    const d = deps()
    ;(d.accountRepo.findWithToken as jest.Mock).mockResolvedValue({
      userId: 'u1',
      providerAccountId: 'p1',
      accessToken: 'enc',
      threadsTokenStatus: 'EXPIRED',
    })
    const uc = new AnalyticsUseCase(d.accountRepo, d.snapshotRepo, d.insights, d.postRepo, d.queue)
    expect(await uc.runDaily({ accountId: 'a1' })).toEqual({ skipped: 'account_invalid' })
  })

  it('runPost upserts post analytics from insights', async () => {
    const d = deps()
    ;(d.postRepo.findById as jest.Mock).mockResolvedValue({ id: 'post1', threadsPostId: 'tp1' })
    ;(d.insights.getPostInsights as jest.Mock).mockResolvedValue({
      data: [
        { name: 'views', values: [{ value: 10 }, { value: 15 }] },
        { name: 'likes', values: [{ value: 3 }] },
      ],
    })
    ;(d.postRepo.upsertPostAnalytics as jest.Mock).mockResolvedValue(undefined)
    const uc = new AnalyticsUseCase(d.accountRepo, d.snapshotRepo, d.insights, d.postRepo, d.queue)
    await uc.runPost('post1', 'a1')
    expect(d.postRepo.upsertPostAnalytics).toHaveBeenCalledWith('a1', 'tp1', {
      views: 15,
      likes: 3,
      replies: 0,
      reposts: 0,
      quotes: 0,
    })
  })

  it('skips runPost when post has no threadsPostId', async () => {
    const d = deps()
    ;(d.postRepo.findById as jest.Mock).mockResolvedValue({ id: 'post1', threadsPostId: null })
    const uc = new AnalyticsUseCase(d.accountRepo, d.snapshotRepo, d.insights, d.postRepo, d.queue)
    await uc.runPost('post1', 'a1')
    expect(d.insights.getPostInsights).not.toHaveBeenCalled()
  })

  it('marks token expired on OAuth errors', async () => {
    const d = deps()
    ;(d.insights.getAccountInsights as jest.Mock).mockRejectedValue({
      response: { status: 401, data: { error: { code: 190 } } },
    })
    const uc = new AnalyticsUseCase(d.accountRepo, d.snapshotRepo, d.insights, d.postRepo, d.queue)
    const res = await uc.runDaily({ accountId: 'a1' })
    expect(res).toEqual({ skipped: 'token_expired' })
    expect(d.accountRepo.markTokenExpired).toHaveBeenCalledWith('a1')
  })
})
