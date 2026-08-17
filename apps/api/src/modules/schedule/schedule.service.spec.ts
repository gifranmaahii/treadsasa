import { ScheduleService } from './schedule.service'

describe('ScheduleService', () => {
  it('passes accountId and date range into Prisma where', async () => {
    const findMany = jest.fn().mockResolvedValue([])
    const prisma = {
      scheduledPost: { findMany },
    } as any
    const publishQueue = {} as any
    const service = new ScheduleService(prisma, { create: jest.fn() } as never, { enqueuePublish: jest.fn().mockResolvedValue('job-1') } as never, publishQueue)

    await service.findAll(
      'user-1',
      '2026-08-01T00:00:00.000Z',
      '2026-08-31T23:59:59.000Z',
      'acc-1',
    )

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'user-1',
          accountId: 'acc-1',
          scheduledAt: {
            gte: new Date('2026-08-01T00:00:00.000Z'),
            lte: new Date('2026-08-31T23:59:59.000Z'),
          },
          status: { in: ['PENDING', 'PROCESSING'] },
        },
      }),
    )
  })

  it('omits accountId and scheduledAt when filters are absent, defaults status', async () => {
    const findMany = jest.fn().mockResolvedValue([])
    const prisma = {
      scheduledPost: { findMany },
    } as any
    const service = new ScheduleService(prisma, { create: jest.fn() } as never, { enqueuePublish: jest.fn().mockResolvedValue('job-1') } as never, {} as any)

    await service.findAll('user-1')

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1', status: { in: ['PENDING', 'PROCESSING'] } },
      }),
    )
  })

  it('respects custom statusFilter override', async () => {
    const findMany = jest.fn().mockResolvedValue([])
    const prisma = {
      scheduledPost: { findMany },
    } as any
    const service = new ScheduleService(prisma, { create: jest.fn() } as never, { enqueuePublish: jest.fn().mockResolvedValue('job-1') } as never, {} as any)

    await service.findAll('user-1', undefined, undefined, undefined, ['COMPLETED', 'FAILED'])

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'user-1',
          status: { in: ['COMPLETED', 'FAILED'] },
        },
      }),
    )
  })
})
