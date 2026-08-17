import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../config/database/prisma.service'
import type { AiLearningRun, Prisma } from '@prisma/client'
import { AiLearningRunRepository } from '../ports'

/** Implementasi AiLearningRunRepository via Prisma. */
@Injectable()
export class PrismaLearningRunRepository extends AiLearningRunRepository {
  constructor(private readonly prisma: PrismaService) {
    super()
  }

  create(data: Prisma.AiLearningRunUncheckedCreateInput): Promise<AiLearningRun> {
    return this.prisma.aiLearningRun.create({ data })
  }

  listByAccount(accountId: string, limit = 30): Promise<AiLearningRun[]> {
    return this.prisma.aiLearningRun.findMany({
      where: { accountId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    })
  }
}
