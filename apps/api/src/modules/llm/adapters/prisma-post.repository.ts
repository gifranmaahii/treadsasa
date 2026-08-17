import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../config/database/prisma.service'
import type { Post, PostStatus, Prisma } from '@prisma/client'
import { PostRepository } from '../ports'

/** Implementasi PostRepository via Prisma. */
@Injectable()
export class PrismaPostRepository extends PostRepository {
  constructor(private readonly prisma: PrismaService) {
    super()
  }

  findByAutomationId(automationId: string): Promise<Post[]> {
    return this.prisma.post.findMany({ where: { automationId } })
  }

  findById(id: string): Promise<Post | null> {
    return this.prisma.post.findUnique({ where: { id } })
  }

  create(data: Prisma.PostUncheckedCreateInput): Promise<Post> {
    return this.prisma.post.create({ data })
  }

  async findPublishedWithMetrics(
    accountId: string,
    since: Date,
    take = 20,
  ): Promise<
    Array<{
      id: string
      text: string
      publishedAt: Date | null
      views: number
      likes: number
      replies: number
      reposts: number
      quotes: number
      engagement: number
    }>
  > {
    const posts = await this.prisma.post.findMany({
      where: { accountId, status: 'PUBLISHED', threadsPostId: { not: null }, publishedAt: { gte: since } },
      orderBy: { publishedAt: 'desc' },
      take,
      select: { id: true, text: true, threadsPostId: true, publishedAt: true },
    })
    const analytics = await this.prisma.postAnalytics.findMany({
      where: { postId: { in: posts.map((p) => p.threadsPostId as string) } },
      orderBy: { date: 'desc' },
    })
    // Ambil baris analytics TERBARU per post (satu batch, ganti N+1 worker lama)
    const latestByPost = new Map<string, (typeof analytics)[number]>()
    for (const a of analytics) {
      if (!latestByPost.has(a.postId)) latestByPost.set(a.postId, a)
    }
    return posts.map((post) => {
      const a = latestByPost.get(post.threadsPostId as string)
      const views = a?.views ?? 0
      const engagement = (a?.likes ?? 0) + (a?.replies ?? 0) + (a?.reposts ?? 0) + (a?.quotes ?? 0)
      return {
        id: post.id,
        text: post.text.slice(0, 120),
        publishedAt: post.publishedAt,
        views,
        likes: a?.likes ?? 0,
        replies: a?.replies ?? 0,
        reposts: a?.reposts ?? 0,
        quotes: a?.quotes ?? 0,
        engagement,
      }
    })
  }

  findLastSuccessful(accountId: string): Promise<string | undefined> {
    return this.prisma.post
      .findFirst({
        where: { accountId, status: { in: ['PUBLISHED', 'SCHEDULED'] }, automationId: { not: null } },
        orderBy: { createdAt: 'desc' },
        select: { text: true },
      })
      .then((row) => row?.text ?? undefined)
  }

  upsertThreadPost(
    threadsPostId: string,
    data: { accountId: string; userId: string; text: string; mediaUrls: string[]; permalink?: string | null; publishedAt?: Date | null },
  ): Promise<Post> {
    return this.prisma.post.upsert({
      where: { threadsPostId },
      create: { threadsPostId, status: 'PUBLISHED', ...data },
      update: {
        text: data.text,
        mediaUrls: data.mediaUrls,
        permalink: data.permalink ?? null,
        publishedAt: data.publishedAt ?? null,
      },
    })
  }

  findPublishedSinceIds(accountId: string, since: Date, take = 20): Promise<Post[]> {
    return this.prisma.post.findMany({
      where: { accountId, status: 'PUBLISHED', threadsPostId: { not: null }, publishedAt: { gte: since } },
      orderBy: { publishedAt: 'desc' },
      take,
    })
  }

  async upsertPostAnalytics(
    accountId: string,
    threadsPostId: string,
    data: { views: number; likes: number; replies: number; reposts: number; quotes: number },
  ): Promise<void> {
    await this.prisma.postAnalytics
      .upsert({
        where: { accountId_postId: { accountId, postId: threadsPostId } },
        create: { postId: threadsPostId, accountId, ...data },
        update: { ...data },
      })
      .then(() => undefined)
  }

  async recentCtaCount(automationId: string, limit = 3): Promise<number> {
    const recent = await this.prisma.post.findMany({
      where: { automationId, status: { in: ['SCHEDULED', 'PUBLISHED'] } },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { ctaLink: true },
    })
    return recent.filter((p) => !!p.ctaLink).length
  }

  delete(id: string): Promise<Post> {
    return this.prisma.post.delete({ where: { id } })
  }

  upsertStatus(id: string, status: PostStatus, data?: Partial<Post>): Promise<Post> {
    return this.prisma.post.update({
      where: { id },
      data: {
        status,
        ...(data?.errorMessage !== undefined ? { errorMessage: data.errorMessage } : {}),
        ...(data?.permalink !== undefined ? { permalink: data.permalink } : {}),
        ...(data?.threadsPostId !== undefined ? { threadsPostId: data.threadsPostId } : {}),
        ...(data?.publishedAt !== undefined ? { publishedAt: data.publishedAt } : {}),
      },
    })
  }
}
