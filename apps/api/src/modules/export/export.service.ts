import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../../config/database/prisma.service'

@Injectable()
export class ExportService {
  private readonly logger = new Logger(ExportService.name)

  constructor(private prisma: PrismaService) {}

  async exportCsv(userId: string, accountId?: string) {
    const where: any = { userId, status: 'PUBLISHED' }
    if (accountId) where.accountId = accountId

    const posts = await this.prisma.post.findMany({
      where,
      include: {
        account: {
          select: { threadsUsername: true, threadsName: true },
        },
      },
      orderBy: { publishedAt: 'desc' },
    })

    // Get analytics for each post — batch (satu query IN), tanpa N+1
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
          clicks: analytics?.clicks || 0,
        },
      }
    })

    // Build CSV
    const headers = [
      'Post ID',
      'Text',
      'Account',
      'Status',
      'Published At',
      'Views',
      'Likes',
      'Replies',
      'Reposts',
      'Quotes',
      'Clicks',
      'Permalink',
    ]

    const rows = postsWithMetrics.map((post) => [
      post.id,
      `"${post.text.replace(/"/g, '""')}"`,
      post.account.threadsUsername || '',
      post.status,
      post.publishedAt?.toISOString() || '',
      post.metrics.views,
      post.metrics.likes,
      post.metrics.replies,
      post.metrics.reposts,
      post.metrics.quotes,
      post.metrics.clicks,
      post.permalink || '',
    ])

    const csv = [
      headers.join(','),
      ...rows.map((row) => row.join(',')),
    ].join('\n')

    return {
      csv,
      filename: `threadsage-export-${new Date().toISOString().split('T')[0]}.csv`,
      totalPosts: postsWithMetrics.length,
    }
  }
}
