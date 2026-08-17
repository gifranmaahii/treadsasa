import { Injectable, Logger, NotFoundException } from '@nestjs/common'
import { InjectQueue } from '@nestjs/bullmq'
import { Queue } from 'bullmq'
import { PrismaService } from '../../config/database/prisma.service'
import { ThreadsClient } from '../threads/threads.client'
import { EncryptionService } from '../auth/encryption.service'
import { accountEngagementRate } from './metrics'

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name)

  constructor(
    private prisma: PrismaService,
    @InjectQueue('analytics-fetch') private analyticsQueue: Queue,
    private threadsClient: ThreadsClient,
    private encryption: EncryptionService,
  ) {}

  /**
   * Dashboard overview — aggregated metrics for all accounts (or one)
   */
  async getOverview(
    userId: string,
    period: '7d' | '30d' | '90d' = '7d',
    accountId?: string,
  ) {
    const daysMap = { '7d': 7, '30d': 30, '90d': 90 }
    const days = daysMap[period] || 7
    const since = new Date()
    since.setDate(since.getDate() - days)

    const accounts = await this.prisma.account.findMany({
      where: {
        userId,
        ...(accountId ? { id: accountId } : {}),
      },
      select: { id: true, threadsUsername: true, threadsName: true, threadsImage: true, providerAccountId: true, accessToken: true },
    })

    // Get time-series data (last N days of snapshots)
    const timeSeries = await this.prisma.analyticsSnapshot.findMany({
      where: {
        accountId: { in: accounts.map((a) => a.id) },
        date: { gte: since },
      },
      orderBy: { date: 'asc' },
    })

    // Get latest snapshot for follower count (current, not sum) — batch, tanpa N+1
    const allSnapshots = await this.prisma.analyticsSnapshot.findMany({
      where: { accountId: { in: accounts.map((a) => a.id) } },
      orderBy: { date: 'desc' },
    })
    const latestSnapshots = accounts.map((account) =>
      allSnapshots.find((s2) => s2.accountId === account.id),
    )

    const today = new Date()
    today.setHours(0, 0, 0, 0)

    for (let i = 0; i < accounts.length; i++) {
      const latest = latestSnapshots[i]
      if (!latest || latest.date < today) {
        try {
          // jobId stabil → BullMQ dedupe: refresh dashboard berulang tidak menumpuk job daily
          await this.analyticsQueue.add(
            'daily',
            { type: 'daily', accountId: accounts[i].id },
            {
              jobId: `analytics-daily-${accounts[i].id}-${new Date().toISOString().slice(0, 10)}`,
              priority: 2,
              removeOnComplete: true,
              removeOnFail: true,
            },
          )
        } catch (err) {
          this.logger.warn(`Failed to enqueue daily analytics for ${accounts[i].id}: ${err.message}`)
        }
      }
    }

    const postAccountFilter = accountId
      ? { userId, accountId }
      : { userId }

    // Impressions tetap dari SUM time-series (snapshot harian)
    let totalFollowers = 0
    let totalImpressions = 0
    let totalEngagement = 0
    let totalLikes = 0
    let totalReplies = 0
    let totalReposts = 0
    let totalQuotes = 0
    for (const s of timeSeries) {
      totalImpressions += s.impressions || 0
    }

    // Engagement dari Meta period totals (live API call)
    let metaFallback = false
    for (const account of accounts) {
      if (!account.providerAccountId || !account.accessToken) {
        metaFallback = true
        continue
      }
      try {
        const accessToken = this.encryption.decrypt(account.accessToken)
        const apiUntil = new Date()
        const insights = await this.threadsClient.getAccountInsights(
          account.providerAccountId,
          accessToken,
          'likes,replies,reposts,quotes',
          since.toISOString(),
          apiUntil.toISOString(),
        )
        for (const item of insights.data) {
          if (item.total_value) {
            switch (item.name) {
              case 'likes': totalLikes += item.total_value.value; break
              case 'replies': totalReplies += item.total_value.value; break
              case 'reposts': totalReposts += item.total_value.value; break
              case 'quotes': totalQuotes += item.total_value.value; break
            }
          }
        }
      } catch {
        this.logger.warn(`Meta period engagement call failed for account ${account.id}, falling back to snapshot SUM`)
        metaFallback = true
      }
    }

    // Fallback: jika Meta call gagal, gunakan SUM snapshot (seperti sekarang)
    if (metaFallback) {
      totalLikes = 0
      totalReplies = 0
      totalReposts = 0
      totalQuotes = 0
      for (const s of timeSeries) {
        totalLikes += s.likesCount || 0
        totalReplies += s.repliesCount || 0
        totalReposts += s.repostsCount || 0
        totalQuotes += s.quotesCount || 0
      }
    }

    totalEngagement = totalLikes + totalReplies + totalReposts + totalQuotes

    // Follower count from latest snapshot (current, not sum)
    for (const s of latestSnapshots) {
      if (s) {
        totalFollowers += s.followersCount || 0
      }
    }

    // Engagement rate (Account ER — satu sumber formula, ADR-0010)
    const engagementRate = accountEngagementRate(totalEngagement, totalImpressions)

    // Recent posts in period
    const recentPostsCount = await this.prisma.post.count({
      where: { ...postAccountFilter, createdAt: { gte: since } },
    })

    // Total published posts ever
    const totalPosts = await this.prisma.post.count({
      where: { ...postAccountFilter, status: 'PUBLISHED' },
    })

    // Recent 5 published posts with metrics
    const recentPosts = await this.prisma.post.findMany({
      where: { ...postAccountFilter, status: 'PUBLISHED' },
      orderBy: { publishedAt: 'desc' },
      take: 5,
      include: {
        account: {
          select: { id: true, threadsUsername: true, threadsName: true },
        },
      },
    })

    // Recent posts metrics — batch (satu query IN), tanpa N+1 per post
    const threadsPostIds = recentPosts.map((p) => p.threadsPostId).filter(Boolean) as string[]
    const latestAnalytics = await this.prisma.postAnalytics.findMany({
      where: { postId: { in: threadsPostIds } },
      orderBy: { date: 'desc' },
    })
    const latestByPost = new Map<string, (typeof latestAnalytics)[number]>()
    for (const a of latestAnalytics) {
      if (!latestByPost.has(a.postId)) latestByPost.set(a.postId, a)
    }
    const recentPostsWithMetrics = recentPosts.map((post) => {
      const analytics = post.threadsPostId ? latestByPost.get(post.threadsPostId) : undefined
      return {
        ...post,
        metrics: {
          views: analytics?.views || 0,
          likes: analytics?.likes || 0,
          replies: analytics?.replies || 0,
          reposts: analytics?.reposts || 0,
          quotes: analytics?.quotes || 0,
        },
      }
    })

    // Aggregate time-series by date for chart
    const aggregatedTimeSeries = timeSeries.reduce(
      (acc: Record<string, any>, s) => {
        const dateKey = s.date.toISOString().split('T')[0]
        if (!acc[dateKey]) {
          acc[dateKey] = { date: dateKey, impressions: 0 }
        }
        acc[dateKey].impressions += s.impressions || 0
        return acc
      },
      {},
    )

    const followersDelta = accountId
      ? (latestSnapshots[0]?.followersDelta ?? null)
      : latestSnapshots.reduce((sum, s) => sum + (s?.followersDelta ?? 0), 0)

    const hasSnapshots = timeSeries.length > 0
    let syncStatus: 'pending' | 'ready' | 'empty' = 'pending'
    if (hasSnapshots) {
      const anyNonZero = timeSeries.some(
        (s) => (s.impressions || 0) > 0 || (s.likesCount || 0) > 0 || (s.followersCount || 0) > 0,
      )
      syncStatus = anyNonZero ? 'ready' : 'empty'
    }

    return {
      followers: totalFollowers,
      followersDelta,
      impressions: totalImpressions,
      engagementRate,
      likes: totalLikes,
      replies: totalReplies,
      reposts: totalReposts,
      quotes: totalQuotes,
      postsCount: recentPostsCount,
      totalPosts,
      period: period as '7d' | '30d' | '90d',
      engagementTrend: Object.values(aggregatedTimeSeries).sort(
        (a: any, b: any) => a.date.localeCompare(b.date),
      ).map((d: any) => ({ date: d.date, value: d.impressions })),
      syncStatus,
      hasSnapshots,
      recentPosts: recentPostsWithMetrics,
      accounts: accounts.map((a, i) => ({
        id: a.id,
        threadsUsername: a.threadsUsername,
        threadsName: a.threadsName,
        threadsImage: a.threadsImage,
        followers: latestSnapshots[i]?.followersCount || 0,
      })),
    }
  }

  /**
   * Get per-post analytics
   */
  async getPostAnalytics(
    threadsPostId: string,
    userId: string,
  ) {
    // Find the post in our DB
    const post = await this.prisma.post.findFirst({
      where: { threadsPostId, userId },
      include: {
        account: {
          select: { id: true, threadsUsername: true, threadsName: true },
        },
      },
    })

    if (!post) {
      throw new NotFoundException('Post not found')
    }

    // Get stored analytics
    const analytics = await this.prisma.postAnalytics.findMany({
      where: { postId: threadsPostId },
      orderBy: { date: 'asc' },
    })

    // Aggregate latest metrics
    const latest = analytics.length > 0 ? analytics[analytics.length - 1] : null

    return {
      post,
      metrics: {
        views: latest?.views || 0,
        likes: latest?.likes || 0,
        replies: latest?.replies || 0,
        reposts: latest?.reposts || 0,
        quotes: latest?.quotes || 0,
        clicks: latest?.clicks || 0,
      },
      timeSeries: analytics.map((a) => ({
        date: a.date.toISOString().split('T')[0],
        views: a.views || 0,
        likes: a.likes || 0,
        replies: a.replies || 0,
        reposts: a.reposts || 0,
        quotes: a.quotes || 0,
      })),
    }
  }

  /**
   * List all posts analytics (paginated)
   */
  async listPostAnalytics(
    userId: string,
    page = 1,
    limit = 20,
    accountId?: string,
  ) {
    const where: any = { userId, status: 'PUBLISHED', threadsPostId: { not: null } }
    if (accountId) where.accountId = accountId

    const [posts, total] = await Promise.all([
      this.prisma.post.findMany({
        where,
        include: {
          account: {
            select: { id: true, threadsUsername: true, threadsName: true },
          },
        },
        orderBy: { publishedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.post.count({ where }),
    ])

    // Attach latest metrics for each post
    // Batch post-analytics (satu query IN), tanpa N+1
    const threadPostIds = posts.map((p) => p.threadsPostId).filter(Boolean) as string[]
    const latestAnalytics = await this.prisma.postAnalytics.findMany({
      where: { postId: { in: threadPostIds } },
      orderBy: { date: 'desc' },
    })
    const latestByPost = new Map<string, (typeof latestAnalytics)[number]>()
    for (const a of latestAnalytics) {
      if (!latestByPost.has(a.postId)) latestByPost.set(a.postId, a)
    }
    const postsWithMetrics = posts.map((post) => {
      const analytics = post.threadsPostId ? latestByPost.get(post.threadsPostId) : undefined
      return {
        ...post,
        metrics: {
          views: analytics?.views || 0,
          likes: analytics?.likes || 0,
          replies: analytics?.replies || 0,
          reposts: analytics?.reposts || 0,
          quotes: analytics?.quotes || 0,
        },
      }
    })

    return {
      data: postsWithMetrics,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    }
  }
}
