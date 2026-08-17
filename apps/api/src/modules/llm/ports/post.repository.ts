import type { Post, PostStatus, Prisma } from '@prisma/client'

/** Port repository post — lifecycle status post AI/scheduled. */
export abstract class PostRepository {
  abstract findById(id: string): Promise<Post | null>
  abstract findByAutomationId(automationId: string): Promise<Post[]>
  abstract upsertStatus(id: string, status: PostStatus, data?: Partial<Post>): Promise<Post>
  abstract create(data: Prisma.PostUncheckedCreateInput): Promise<Post>
  abstract findLastSuccessful(accountId: string): Promise<string | undefined>
  abstract upsertThreadPost(
    threadsPostId: string,
    data: { accountId: string; userId: string; text: string; mediaUrls: string[]; permalink?: string | null; publishedAt?: Date | null },
  ): Promise<Post>
  abstract findPublishedSinceIds(accountId: string, since: Date, take?: number): Promise<Post[]>
  abstract upsertPostAnalytics(
    accountId: string,
    threadsPostId: string,
    data: { views: number; likes: number; replies: number; reposts: number; quotes: number },
  ): Promise<void>
  abstract findPublishedWithMetrics(
    accountId: string,
    since: Date,
    take?: number,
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
  >
  abstract recentCtaCount(automationId: string, limit?: number): Promise<number>
  abstract delete(id: string): Promise<Post>
}
