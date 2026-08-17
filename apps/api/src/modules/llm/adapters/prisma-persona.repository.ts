import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../config/database/prisma.service'
import type { AiPersona, Prisma } from '@prisma/client'
import { AiPersonaRepository } from '../ports'

/** Implementasi AiPersonaRepository via Prisma. */
@Injectable()
export class PrismaPersonaRepository extends AiPersonaRepository {
  constructor(private readonly prisma: PrismaService) {
    super()
  }

  findById(id: string): Promise<AiPersona | null> {
    return this.prisma.aiPersona.findUnique({ where: { id } })
  }

  async setInactiveExcept(userId: string, accountId: string | null, keepId: string): Promise<void> {
    await this.prisma.aiPersona
      .updateMany({
        where: { userId, accountId: accountId ?? undefined, isActive: true, id: { not: keepId } },
        data: { isActive: false },
      })
      .then(() => undefined)
  }

  findActiveAll(): Promise<AiPersona[]> {
    return this.prisma.aiPersona.findMany({ where: { isActive: true } })
  }

  findActiveByAccount(accountId: string): Promise<AiPersona | null> {
    return this.prisma.aiPersona.findFirst({ where: { accountId, isActive: true } })
  }

  findByUserId(userId: string, accountId?: string): Promise<AiPersona[]> {
    return this.prisma.aiPersona.findMany({
      where: { userId, ...(accountId ? { accountId } : {}) },
      orderBy: { updatedAt: 'desc' },
    })
  }

  create(data: Prisma.AiPersonaCreateInput): Promise<AiPersona> {
    return this.prisma.aiPersona.create({ data })
  }

  delete(id: string): Promise<AiPersona> {
    return this.prisma.aiPersona.delete({ where: { id } })
  }

  update(id: string, data: Prisma.AiPersonaUpdateInput): Promise<AiPersona> {
    return this.prisma.aiPersona.update({ where: { id }, data })
  }
}
