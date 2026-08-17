import { AnalyticsWorker } from './analytics.worker'

describe('AnalyticsWorker', () => {
  const mockAccount = {
    id: 'acc-1',
    providerAccountId: 'threads-user-1',
    accessToken: 'encrypted-token',
  }

  function createMockViews(): { value: number; end_time: string }[] {
    const entries: { value: number; end_time: string }[] = []
    const start = new Date('2026-05-03T00:00:00+00:00')
    for (let i = 0; i < 90; i++) {
      const d = new Date(start)
      d.setDate(d.getDate() + i)
      entries.push({ value: 100 + i * 50, end_time: d.toISOString().replace(/\.000Z$/, '+00:00') })
    }
    return entries
  }

  const mockTimeSeriesInsights = {
    data: [
      {
        name: 'views',
        values: createMockViews(),
      },
      {
        name: 'likes',
        total_value: { value: 45 },
      },
      {
        name: 'replies',
        total_value: { value: 12 },
      },
      {
        name: 'reposts',
        total_value: { value: 8 },
      },
      {
        name: 'quotes',
        total_value: { value: 3 },
      },
      {
        name: 'followers_count',
        total_value: { value: 1500 },
      },
    ],
  }

  const mockDailyInsights = {
    data: [
      {
        name: 'views',
        values: [{ value: 200, end_time: '2026-07-31T00:00:00+00:00' }],
      },
      {
        name: 'likes',
        total_value: { value: 50 },
      },
      {
        name: 'replies',
        total_value: { value: 15 },
      },
      {
        name: 'reposts',
        total_value: { value: 10 },
      },
      {
        name: 'quotes',
        total_value: { value: 5 },
      },
      {
        name: 'followers_count',
        total_value: { value: 1520 },
      },
    ],
  }

  let worker: AnalyticsWorker
  let prisma: any
  let threadsClient: any
  let encryption: any
  let mockAnalyticsQueue: any
  let analyticsUseCase: { runDaily: jest.Mock; syncRecent: jest.Mock }

  function createWorker() {
    analyticsUseCase = {
      runDaily: jest.fn().mockResolvedValue({ success: true }),
      syncRecent: jest.fn(),
    }
    return new AnalyticsWorker(
      prisma,
      threadsClient,
      encryption,
      analyticsUseCase as never,
      mockAnalyticsQueue,
    )
  }

  beforeEach(() => {
    jest.useFakeTimers()
    jest.setSystemTime(new Date('2026-08-01T00:00:00.000Z'))

    prisma = {
      account: {
        findUnique: jest.fn().mockResolvedValue(mockAccount),
        update: jest.fn().mockResolvedValue({}),
      },
      analyticsSnapshot: {
        count: jest.fn(),
        findFirst: jest.fn(),
        upsert: jest.fn().mockResolvedValue({}),
        create: jest.fn().mockResolvedValue({}),
      },
      post: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    }

    threadsClient = {
      getAccountInsights: jest.fn(),
      listPosts: jest.fn().mockResolvedValue({ data: [] }),
    }

    encryption = {
      decrypt: jest.fn().mockReturnValue('decrypted-token'),
    }

    mockAnalyticsQueue = {
      add: jest.fn().mockResolvedValue({} as any),
    }

    worker = createWorker()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  describe('process daily', () => {
    it('delegates daily job to AnalyticsUseCase.runDaily', async () => {
      const result = await worker.process({
        data: { type: 'daily', accountId: 'acc-1' },
      } as any)
      expect(analyticsUseCase.runDaily).toHaveBeenCalledWith({ accountId: 'acc-1' })
      expect(result).toEqual({ success: true })
    })
  })
})
