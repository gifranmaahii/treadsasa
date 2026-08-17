import type { AnalyticsSnapshot } from '@prisma/client'

export interface SnapshotUpsertData {
  followersCount: number
  followersDelta: number
  impressions: number
  reach: number
  engagement: number
  engagementRate: number
  profileViews: number
  likesCount: number
  repliesCount: number
  repostsCount: number
  quotesCount: number
}

/** Port snapshot analytics — satu seam utk backfill & snapshot harian. */
export abstract class AnalyticsSnapshotRepository {
  abstract count(accountId: string): Promise<number>
  abstract findPreviousBefore(accountId: string, before: Date): Promise<AnalyticsSnapshot | null>
  abstract upsert(accountId: string, date: Date, data: SnapshotUpsertData): Promise<AnalyticsSnapshot>
  abstract findLatest(accountId: string, date?: Date): Promise<AnalyticsSnapshot | null>
  abstract findRange(accountId: string, from: Date, to: Date): Promise<AnalyticsSnapshot[]>
}
