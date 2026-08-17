import { WebhooksService } from './webhooks.service'

describe('WebhooksService (ADR-0015)', () => {
  it('maps follows via entry.id (resolve target account)', async () => {
    const prisma = {
      account: { findFirst: jest.fn().mockResolvedValue({ id: 'a1', userId: 'u1' }) },
      webhookEvent: { create: jest.fn().mockResolvedValue({}) },
    }
    const svc = new WebhooksService(prisma as never, { get: jest.fn() } as never)
    const logger = { warn: jest.fn(), error: jest.fn(), log: jest.fn() }
    ;(svc as any).logger = logger

    await (svc as any).processChange({ field: 'follows', value: {} }, { id: 'threads-acc-1' })

    expect(prisma.account.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { providerAccountId: 'threads-acc-1' } }),
    )
    expect(prisma.webhookEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ eventType: 'follow', accountId: 'a1' }) }),
    )
  })

  it('logs unknown field instead of silently dropping', async () => {
    const prisma = { account: { findFirst: jest.fn() }, webhookEvent: { create: jest.fn() } }
    const svc = new WebhooksService(prisma as never, { get: jest.fn() } as never)
    const logger = { warn: jest.fn(), error: jest.fn(), log: jest.fn() }
    ;(svc as any).logger = logger

    await (svc as any).processChange({ field: 'some_new_field', value: {} }, { id: 'x' })

    expect(logger.warn).toHaveBeenCalled()
    expect(prisma.webhookEvent.create).not.toHaveBeenCalled()
  })
})
