import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../config/database/prisma.service'
import type { AiAutomationSkip } from '@prisma/client'
import { AiAutomationSkipRepository } from '../ports'

/** Implementasi AiAutomationSkipRepository via Prisma. */
@Injectable()
export class PrismaAutomationSkipRepository extends AiAutomationSkipRepository {
  constructor(private readonly prisma: PrismaService) {
    super()
  }

  listByAutomation(automationId: string): Promise<AiAutomationSkip[]> {
    return this.prisma.aiAutomationSkip.findMany({ where: { automationId } })
  }

  async create(data: { automationId: string; accountId: string; slotTime: Date }): Promise<AiAutomationSkip | null> {
    return this.prisma.aiAutomationSkip.create({ data }).catch((err: { code?: string }) => {
      // Duplikat (sudah ada skip utk slot ini) → null (P2002 dedupe, parity worker)
      if (err?.code === 'P2002') return null
      throw err
    })
  }

  deleteOlderThan(automationId: string, before: Date): Promise<number> {
    return this.prisma.aiAutomationSkip
      .deleteMany({ where: { automationId, slotTime: { lt: before } } })
      .then((r) => r.count)
  }
}
