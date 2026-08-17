import { Injectable } from '@nestjs/common'
import {
  AccountRepository,
  AiPersonaRepository,
  PostRepository,
  QueuePort,
} from '../../llm/ports'
import { AnalyticsInsightsPort, AnalyticsSnapshotRepository } from '../ports'
import { accountEngagementRate, postEngagementRatePercent, followersDelta } from '../metrics'
import { isTokenExpiredRule } from '../../../workers/threads-api-error'

export interface AnalyticsDailyInput {
  accountId: string
}

export type AnalyticsOutcome = { success: true; snapshots?: number } | { skipped: string }

const BACKFILL_DAYS = 90
const EARLIEST_EPOCH = 1712991600 * 1000

/**
 * AnalyticsUseCase — alur snapshot harian (backfill 90 hari + snapshot + sync profile/recent + sweep),
 * via ports; worker tinggal panggil. Satu sumber konvensi enqueue 'daily' (ADR-0013).
 */
@Injectable()
export class AnalyticsUseCase {
  constructor(
    private readonly accountRepo: AccountRepository,
    private readonly snapshotRepo: AnalyticsSnapshotRepository,
    private readonly insights: AnalyticsInsightsPort,
    private readonly postRepo: PostRepository,
    private readonly queue: QueuePort,
  ) {}

  async runDaily(input: AnalyticsDailyInput): Promise<AnalyticsOutcome> {
    const account = await this.accountRepo.findWithToken(input.accountId)
    if (!account) return { skipped: 'account_not_found' }
    if (account.threadsTokenStatus !== 'VALID') return { skipped: 'account_invalid' }

    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)

    // Backfill 90 hari sekali (first run)
    const existingCount = await this.snapshotRepo.count(input.accountId)
    if (existingCount === 0) {
      const ninetyDaysAgo = new Date(today)
      ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - BACKFILL_DAYS)
      const backfillSince = ninetyDaysAgo < new Date(EARLIEST_EPOCH) ? new Date(EARLIEST_EPOCH) : ninetyDaysAgo
      await this.backfill(input.accountId, account.providerAccountId, account.accessToken, backfillSince, today)
    }

    try {
      const insights = await this.insights.getAccountInsights(
        account.providerAccountId,
        account.accessToken,
        undefined,
        yesterday.toISOString(),
        today.toISOString(),
      )
      const metrics: Record<string, number> = {}
      for (const item of insights.data) {
        if (item.total_value) metrics[item.name] = item.total_value.value
        else if (item.values?.length) metrics[item.name] = item.values[0].value
      }

      const previous = await this.snapshotRepo.findPreviousBefore(input.accountId, yesterday)
      const followersCount = metrics.followers_count || 0
      const delta = previous ? followersDelta(previous.followersCount, followersCount) : 0

      const engagement =
        (metrics.likes || 0) + (metrics.replies || 0) + (metrics.reposts || 0) + (metrics.quotes || 0)
      await this.snapshotRepo.upsert(input.accountId, yesterday, {
        followersCount,
        followersDelta: delta,
        impressions: metrics.views || 0,
        reach: 0,
        engagement,
        engagementRate: postEngagementRatePercent(
          (metrics.likes || 0) + (metrics.replies || 0) + (metrics.reposts || 0),
          metrics.views || 0,
        ),
        profileViews: metrics.views || 0,
        likesCount: metrics.likes || 0,
        repliesCount: metrics.replies || 0,
        repostsCount: metrics.reposts || 0,
        quotesCount: metrics.quotes || 0,
      })

      await this.accountRepo.updateFollowerCount(input.accountId, followersCount)
      await this.syncRecentPosts(input.accountId, account)
      await this.sweepPostMetrics(input.accountId)
      return { success: true }
    } catch (err) {
      if (isTokenExpiredRule(err)) {
        await this.accountRepo.markTokenExpired(input.accountId)
        return { skipped: 'token_expired' }
      }
      throw err
    }
  }

  /** Backfill 90 hari dari time-series (first run). */
  private async backfill(
    accountId: string,
    providerAccountId: string,
    accessToken: string,
    backfillSince: Date,
    today: Date,
  ): Promise<void> {
    const insights = await this.insights.getAccountInsights(
      providerAccountId,
      accessToken,
      undefined,
      backfillSince.toISOString(),
      today.toISOString(),
    )
    const viewsValues: number[] = []
    let cumulativeLikes = 0
    let cumulativeReplies = 0
    let cumulativeReposts = 0
    let cumulativeQuotes = 0
    let followersCount = 0

    for (const item of insights.data) {
      if (item.name === 'views' && item.values?.length) {
        for (const v of item.values) viewsValues.push(v.value)
      } else if (item.total_value) {
        switch (item.name) {
          case 'likes': cumulativeLikes = item.total_value.value; break
          case 'replies': cumulativeReplies = item.total_value.value; break
          case 'reposts': cumulativeReposts = item.total_value.value; break
          case 'quotes': cumulativeQuotes = item.total_value.value; break
          case 'followers_count': followersCount = item.total_value.value; break
        }
      }
    }

    for (let i = 0; i < viewsValues.length; i++) {
      const snapshotDate = new Date(backfillSince)
      snapshotDate.setDate(snapshotDate.getDate() + i)
      const isLatest = i === viewsValues.length - 1
      const impressions = viewsValues[i] || 0
      const engagement = isLatest ? cumulativeLikes + cumulativeReplies + cumulativeReposts + cumulativeQuotes : 0
      await this.snapshotRepo.upsert(accountId, snapshotDate, {
        followersCount: isLatest ? followersCount : 0,
        followersDelta: 0,
        impressions,
        reach: 0,
        engagement,
        engagementRate: accountEngagementRate(engagement, impressions),
        profileViews: impressions,
        likesCount: isLatest ? cumulativeLikes : 0,
        repliesCount: isLatest ? cumulativeReplies : 0,
        repostsCount: isLatest ? cumulativeReposts : 0,
        quotesCount: isLatest ? cumulativeQuotes : 0,
      })
    }
  }

  /** Jalur 'post': fetch insights per post → upsert postAnalytics (anti dobel, snapshot terbaru). */
  async runPost(postId: string, accountId: string): Promise<void> {
    const account = await this.accountRepo.findWithToken(accountId)
    if (!account) return
    const post = await this.postRepo.findById(postId)
    if (!post || !post.threadsPostId) return

    const insights = await this.insights.getPostInsights(account.providerAccountId, account.accessToken, post.threadsPostId)
    const metrics: Record<string, number> = {}
    for (const item of insights.data) {
      if (item.values?.length) metrics[item.name] = item.values[item.values.length - 1].value
    }
    await this.postRepo.upsertPostAnalytics(accountId, post.threadsPostId, {
      views: metrics.views || 0,
      likes: metrics.likes || 0,
      replies: metrics.replies || 0,
      reposts: metrics.reposts || 0,
      quotes: metrics.quotes || 0,
    })
  }

  /** Sync 5 post terbaru dari Meta → Post lokal + enqueue post analytics (juga utk job 'recent-posts'). */
  async syncRecent(accountId: string): Promise<void> {
    const account = await this.accountRepo.findWithToken(accountId)
    if (!account) return
    await this.syncRecentPosts(accountId, account)
  }

  private async syncRecentPosts(
    accountId: string,
    account: { userId: string; providerAccountId: string; accessToken: string },
  ): Promise<void> {
    try {
      const result = await this.insights.listPosts(account.providerAccountId, account.accessToken, 5)
      for (const tp of result.data || []) {
        if (tp.media_type === 'REPOST_FACADE') continue
        const text = tp.text ? tp.text.slice(0, 500) : ''
        const mediaUrls = tp.media_url ? [tp.media_url] : []
        const publishedAt = tp.timestamp ? new Date(tp.timestamp) : null
        const upserted = await this.postRepo.upsertThreadPost(tp.id, {
          accountId,
          userId: account.userId,
          text,
          mediaUrls,
          permalink: tp.permalink || null,
          publishedAt,
        })
        await this.queue.enqueueAnalyticsPost(upserted.id, accountId)
      }
    } catch (err) {
      if (!isTokenExpiredRule(err)) throw err
    }
  }

  /** Sweep post metrics 14 hari (cap 20). */
  private async sweepPostMetrics(accountId: string, days = 14, cap = 20): Promise<void> {
    const since = new Date()
    since.setDate(since.getDate() - days)
    const posts = await this.postRepo.findPublishedSinceIds(accountId, since, cap)
    for (const post of posts) {
      await this.queue.enqueueAnalyticsPost(post.id, accountId).catch(() => undefined)
    }
  }
}
