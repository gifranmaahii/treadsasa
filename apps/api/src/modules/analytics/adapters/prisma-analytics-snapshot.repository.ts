import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../config/database/prisma.service'
import type { AnalyticsSnapshot } from '@prisma/client'
import { AnalyticsSnapshotRepository, type SnapshotUpsertData } from '../ports'

/** Implementasi AnalyticsSnapshotRepository via Prisma. */
@Injectable()
export class PrismaAnalyticsSnapshotRepository extends AnalyticsSnapshotRepository {
  constructor(private readonly prisma: PrismaService) {
    super()
  }

  count(accountId: string): Promise<number> {
    return this.prisma.analyticsSnapshot.count({ where: { accountId } })
  }

  findPreviousBefore(accountId: string, before: Date): Promise<AnalyticsSnapshot | null> {
    return this.prisma.analyticsSnapshot.findFirst({
      where: { accountId, date: { lt: before } },
      orderBy: { date: 'desc' },
    })
  }

  upsert(accountId: string, date: Date, data: SnapshotUpsertData): Promise<AnalyticsSnapshot> {
    return this.prisma.analyticsSnapshot.upsert({
      where: { accountId_date: { accountId, date } },
      create: { accountId, date, ...data },
      update: { ...data },
    })
  }

  findLatest(accountId: string, date?: Date): Promise<AnalyticsSnapshot | null> {
    return this.prisma.analyticsSnapshot.findFirst({
      where: { accountId, ...(date ? { date: { lt: date } } : {}) },
      orderBy: { date: 'desc' },
    })
  }

  findRange(accountId: string, from: Date, to: Date): Promise<AnalyticsSnapshot[]> {
    return this.prisma.analyticsSnapshot.findMany({
      where: { accountId, date: { gte: from, lte: to } },
      orderBy: { date: 'asc' },
    })
  }
}
