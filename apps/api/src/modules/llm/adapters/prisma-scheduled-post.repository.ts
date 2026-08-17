import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../config/database/prisma.service'
import type { ScheduledPost, ScheduleStatus } from '@prisma/client'
import { ScheduledPostRepository } from '../ports'

/** Implementasi ScheduledPostRepository via Prisma. */
@Injectable()
export class PrismaScheduledPostRepository extends ScheduledPostRepository {
  constructor(private readonly prisma: PrismaService) {
    super()
  }

  listPending(accountId: string): Promise<ScheduledPost[]> {
    return this.prisma.scheduledPost.findMany({
      where: { accountId, status: 'PENDING' },
    })
  }

  markJobComplete(id: string, status: ScheduleStatus, jobId?: string): Promise<ScheduledPost> {
    return this.prisma.scheduledPost.update({
      where: { id },
      data: { status, ...(jobId ? { jobId } : {}) },
    })
  }

  delete(id: string): Promise<ScheduledPost> {
    return this.prisma.scheduledPost.delete({ where: { id } })
  }

  create(data: {
    postId: string
    userId: string
    accountId: string
    scheduledAt: Date
  }): Promise<ScheduledPost> {
    return this.prisma.scheduledPost.create({ data })
  }

  setJobId(id: string, jobId: string): Promise<ScheduledPost> {
    return this.prisma.scheduledPost.update({ where: { id }, data: { jobId } })
  }

  async slotTaken(accountId: string, automationId: string, fromMs: number): Promise<number[]> {
    const rows = await this.prisma.scheduledPost.findMany({
      where: {
        accountId,
        scheduledAt: { gte: new Date(fromMs) },
        post: { automationId, status: { not: 'DRAFT' } },
      },
      select: { scheduledAt: true },
    })
    return rows.map((r) => Math.round(r.scheduledAt.getTime() / 60_000))
  }

  findBySlotMinute(
    accountId: string,
    automationId: string,
    scheduledAt: Date,
  ): Promise<ScheduledPost | null> {
    const target = new Date(scheduledAt.getTime())
    return this.prisma.scheduledPost.findFirst({
      where: {
        accountId,
        scheduledAt: {
          gte: new Date(target.getTime() - 60_000),
          lte: new Date(target.getTime() + 60_000),
        },
        post: { automationId, status: { not: 'DRAFT' } },
      },
    })
  }
}
