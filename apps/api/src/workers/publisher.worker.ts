import {
  Processor,
  WorkerHost,
  OnWorkerEvent,
  InjectQueue,
} from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { Job, Queue } from 'bullmq'
import { CtaLink } from '../modules/llm/goals'
import { PrismaService } from '../config/database/prisma.service'
import { ThreadsClient } from '../modules/threads/threads.client'
import { EncryptionService } from '../modules/auth/encryption.service'
import { AuthService } from '../modules/auth/auth.service'
import { mediaTypeFromUrl } from './media-type'
import { parseThreadsApiError } from './threads-api-error'
import { PublishLimitPort } from '../modules/llm/ports'
import { CtaReplyUseCase } from '../modules/llm/usecases'

interface ThreadsApiError {
  message: string
  type?: string
  code?: number
  error_subcode?: number
  isTransient: boolean
  isTokenExpired: boolean
  fbtrace_id?: string
}

@Processor('post-publish')
export class PublisherWorker extends WorkerHost {
  private readonly logger = new Logger(PublisherWorker.name)

  constructor(
    private prisma: PrismaService,
    private threadsClient: ThreadsClient,
    private encryption: EncryptionService,
    private authService: AuthService,
    private publishLimitPort: PublishLimitPort,
    private ctaReplyUseCase: CtaReplyUseCase,
    @InjectQueue('post-publish') private publishQueue: Queue,
    @InjectQueue('analytics-fetch') private analyticsQueue: Queue,
  ) {
    super()
  }

  async process(job: Job<{
    type?: string
    postId: string
    accountId: string
    userId: string
  }>): Promise<any> {
    const { type, postId, accountId, userId } = job.data

    // CTA auto-reply: publish link sebagai reply (bukan di post utama)
    if (type === 'cta-reply') {
      return this.handleCtaReply(postId, accountId)
    }
    this.logger.log(`Processing publish job for post ${postId}`)

    const post = await this.prisma.post.findUnique({
      where: { id: postId },
    })

    if (!post) {
      throw new Error(`Post ${postId} not found`)
    }

    if (post.status === 'PUBLISHED') {
      this.logger.warn(`Post ${postId} already published, skipping`)
      return { skipped: true, reason: 'already_published' }
    }

    // If this is part of a thread, load all segments
    let threadPosts: any[] = []
    if (post.threadId) {
      threadPosts = await this.prisma.post.findMany({
        where: { threadId: post.threadId },
        orderBy: { threadIndex: 'asc' },
      })

      // If this job is for a non-root segment, skip (root handles entire chain)
      if (post.threadIndex && post.threadIndex > 0) {
        this.logger.log(`Post ${postId} is thread segment ${post.threadIndex}, skipping (root handles chain)`)
        return { skipped: true, reason: 'thread_segment_handled_by_root' }
      }
    }

    const account = await this.prisma.account.findUnique({
      where: { id: accountId },
    })

    if (!account) {
      throw new Error(`Account ${accountId} not found`)
    }

    await this.prisma.post.update({
      where: { id: postId },
      data: { status: 'PUBLISHING' },
    })

    await this.prisma.scheduledPost.updateMany({
      where: { postId },
      data: { status: 'PROCESSING' },
    })

    const threadsUserId = account.providerAccountId
    let accessToken = this.encryption.decrypt(account.accessToken)

    try {
      if (threadPosts.length > 1) {
        return await this.doPublishThread(
          threadPosts, accountId, threadsUserId, accessToken,
        )
      }
      return await this.doPublish(
        post, postId, accountId, threadsUserId, accessToken,
      )
    } catch (err) {
      const errorInfo = parseThreadsApiError(err)

      if (errorInfo.isTokenExpired) {
        try {
          accessToken = await this.authService.refreshAccessToken(accountId)
          this.logger.log(`Token refreshed for account ${accountId}, retrying publish`)

          return await this.doPublish(
            post, postId, accountId, threadsUserId, accessToken,
          )
        } catch (refreshErr) {
          this.logger.error(
            `Token refresh failed for account ${accountId}: ${refreshErr.message}`,
          )
        }
      }

      const attemptsMade = job.attemptsMade ?? 0
      const maxAttempts = job.opts?.attempts ?? 3
      const isLastAttempt = attemptsMade >= maxAttempts - 1

      this.logger.error(
        `Publish failed for post ${postId}: ${errorInfo.message}` +
        (errorInfo.type ? ` [type=${errorInfo.type}, code=${errorInfo.code}]` : '') +
        (errorInfo.fbtrace_id ? ` (fb_trace_id=${errorInfo.fbtrace_id})` : '') +
        (isLastAttempt ? ' (last attempt)' : ''),
      )

      if (errorInfo.isTokenExpired) {
        await this.prisma.account.update({
          where: { id: accountId },
          data: { threadsTokenStatus: 'EXPIRED' },
        })
        this.logger.warn(`Token expired for account ${accountId}, marked as EXPIRED`)
      }

      if (!errorInfo.isTransient || isLastAttempt) {
        const errorMessage = errorInfo.fbtrace_id
          ? `${errorInfo.message} [type=${errorInfo.type}, code=${errorInfo.code}] (fb_trace_id=${errorInfo.fbtrace_id})`
          : errorInfo.message

        await this.prisma.post.update({
          where: { id: postId },
          data: {
            status: 'FAILED',
            errorMessage,
          },
        })

        await this.prisma.scheduledPost.updateMany({
          where: { postId },
          data: { status: 'FAILED' },
        })
      }

      if (errorInfo.isTransient) {
        throw err
      }
    }
  }

  /**
   * Publish a multi-segment thread sequentially.
   * Each segment is published with reply_to_id = previous segment's threadsPostId.
   * If any segment fails, mark all as FAILED.
   */
  private async doPublishThread(
    posts: Array<{
      id: string
      text: string
      mediaUrls: string[]
      topicTag?: string | null
      locationId?: string | null
      locationName?: string | null
      pollOptions?: string[] | null
      textEntities?: any
      gifAttachment?: any
      threadIndex: number
      threadId?: string | null
    }>,
    accountId: string,
    threadsUserId: string,
    accessToken: string,
  ): Promise<any> {
    const rootPost = posts[0]
    let previousThreadsPostId: string | undefined
    const publishedIds: string[] = []

    try {
      for (const post of posts) {
        const apiTextEntities = this.toApiTextEntities(post.textEntities)
        const apiGif = this.toApiGif(post.gifAttachment)
        const containerParams: any = {
          mediaType: post.mediaUrls.length === 0 ? 'TEXT' : 'IMAGE',
          text: post.text,
          ...(post.topicTag && { topicTag: post.topicTag }),
          ...(post.locationId && { locationId: post.locationId }),
          ...(post.pollOptions && post.pollOptions.length >= 2 && {
            pollAttachment: { options: post.pollOptions },
          }),
          ...(apiTextEntities && apiTextEntities.length > 0 && { textEntities: apiTextEntities }),
          ...(apiGif && { gifAttachment: apiGif }),
        }

        if (post.mediaUrls.length > 0) {
          containerParams.mediaUrl = post.mediaUrls[0]
          containerParams.mediaType = mediaTypeFromUrl(post.mediaUrls[0])
        }

        if (previousThreadsPostId) {
          containerParams.replyToId = previousThreadsPostId
        }

        const container = await this.threadsClient.createContainer(
          threadsUserId,
          accessToken,
          containerParams,
        )

        // For media, poll status
        if (containerParams.mediaType !== 'TEXT') {
          const status = await this.pollMediaStatus(container.id, accessToken)
          if (status === 'ERROR') {
            throw new Error(`Media processing failed for container ${container.id}`)
          }
        }

        const published = await this.threadsClient.publishContainer(
          threadsUserId,
          accessToken,
          container.id,
        )

        previousThreadsPostId = published.id
        publishedIds.push(published.id)

        // Update post with threadsPostId
        await this.prisma.post.update({
          where: { id: post.id },
          data: {
            status: 'PUBLISHED',
            threadsPostId: published.id,
            publishedAt: new Date(),
          },
        })
      }

      // Update root post permalink from last published
      const lastPermalink = await this.threadsClient.getPost(
        publishedIds[publishedIds.length - 1],
        accessToken,
      ).catch(() => ({ permalink: undefined }))

      await this.prisma.post.update({
        where: { id: rootPost.id },
        data: { permalink: lastPermalink.permalink },
      })

      return {
        success: true,
        threadsPostId: publishedIds[0],
        threadPostIds: publishedIds,
        permalink: lastPermalink.permalink,
      }
    } catch (err) {
      // Partial fail — mark all thread posts as FAILED
      await this.prisma.post.updateMany({
        where: { threadId: rootPost.threadId },
        data: {
          status: 'FAILED',
          errorMessage: err.message || 'Thread publish failed',
        },
      })
      throw err
    }
  }

  /** Normalize persisted textEntities (camelCase `entityType`) to Threads API `entity_type` shape. */
  private toApiTextEntities(
    entities: any,
  ): Array<{ offset: number; length: number; entity_type: string }> | undefined {
    if (!entities || entities.length === 0) return undefined
    return entities.map((e: any) => ({
      offset: e.offset,
      length: e.length,
      entity_type: e.entityType ?? e.entity_type ?? 'SPOILER',
    }))
  }

  /** Extract the API-attachment shape from persisted gifAttachment JSON (only gif_id + provider are sent upstream). */
  private toApiGif(gif: any): { gif_id: string; provider: string } | undefined {
    if (!gif || !gif.gif_id || !gif.provider) return undefined
    return { gif_id: gif.gif_id, provider: gif.provider }
  }

  private async pollMediaStatus(
    containerId: string,
    accessToken: string,
    maxAttempts = 5,
    intervalMs = 60_000,
  ): Promise<string> {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const status = await this.threadsClient.getContainerStatus(
          containerId,
          accessToken,
        )

        if (status.status === 'FINISHED') return 'FINISHED'
        if (status.status === 'ERROR') return 'ERROR'

        this.logger.log(
          `Media container ${containerId} status: ${status.status} (attempt ${attempt}/${maxAttempts})`,
        )

        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, intervalMs))
        }
      } catch (err) {
        this.logger.warn(`Media status poll error: ${err.message}`)
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, intervalMs))
        }
      }
    }

    return 'TIMEOUT'
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job) {
    this.logger.log(`Job ${job.id} completed`)
  }

  private async doPublish(
    post: {
      text: string
      mediaUrls: string[]
      topicTag?: string | null
      locationId?: string | null
      locationName?: string | null
      pollOptions?: string[] | null
      textEntities?: any
      gifAttachment?: any
      ctaLink?: unknown
      ctaStyle?: string | null
    },
    postId: string,
    accountId: string,
    threadsUserId: string,
    accessToken: string,
  ): Promise<any> {
    let publishedPostId: string
    let permalink: string | undefined

    if (post.mediaUrls.length >= 2) {
      return this.doPublishCarousel(post, postId, accountId, threadsUserId, accessToken)
    }

    if (post.mediaUrls.length === 0) {
      const apiTextEntities = this.toApiTextEntities(post.textEntities)
      const apiGif = this.toApiGif(post.gifAttachment)
      const container = await this.threadsClient.createContainer(
        threadsUserId,
        accessToken,
        {
          mediaType: 'TEXT',
          text: post.text,
          ...(post.topicTag && { topicTag: post.topicTag }),
          ...(post.locationId && { locationId: post.locationId }),
          ...(post.pollOptions && post.pollOptions.length >= 2 && {
            pollAttachment: { options: post.pollOptions },
          }),
          ...(apiTextEntities && apiTextEntities.length > 0 && { textEntities: apiTextEntities }),
          ...(apiGif && { gifAttachment: apiGif }),
        },
      )

      const published = await this.threadsClient.publishContainer(
        threadsUserId,
        accessToken,
        container.id,
      )
      publishedPostId = published.id
      permalink = published.permalink

      if (!permalink) {
        try {
          const postDetail = await this.threadsClient.getPost(
            publishedPostId,
            accessToken,
          )
          permalink = postDetail.permalink
        } catch {}
      }
    } else {
      const mediaType = mediaTypeFromUrl(post.mediaUrls[0])
      const apiTextEntities = this.toApiTextEntities(post.textEntities)

      const mediaContainer = await this.threadsClient.createContainer(
        threadsUserId,
        accessToken,
        {
          mediaType,
          mediaUrl: post.mediaUrls[0],
          text: post.text.length > 0 ? post.text : undefined,
          ...(post.topicTag && { topicTag: post.topicTag }),
          ...(post.locationId && { locationId: post.locationId }),
          ...(apiTextEntities && apiTextEntities.length > 0 && { textEntities: apiTextEntities }),
        },
      )

      const status = await this.pollMediaStatus(
        mediaContainer.id,
        accessToken,
      )

      if (status === 'ERROR') {
        throw new Error(`Media processing failed for container ${mediaContainer.id}`)
      }

      const published = await this.threadsClient.publishContainer(
        threadsUserId,
        accessToken,
        mediaContainer.id,
      )
      publishedPostId = published.id
      permalink = published.permalink
    }

    await this.prisma.post.update({
      where: { id: postId },
      data: {
        status: 'PUBLISHED',
        threadsPostId: publishedPostId,
        permalink,
        publishedAt: new Date(),
      },
    })

    await this.prisma.scheduledPost.updateMany({
      where: { postId },
      data: { status: 'COMPLETED' },
    })

    this.logger.log(`Post ${postId} published successfully as ${publishedPostId}`)

    try {
      // CTA auto-reply terpisah 23-43 menit (hindari reach penalty post ber-link).
      // ctaStyle='reply' → link di reply; ctaStyle='bio' → ajakan "cek link di bio" tanpa URL.
      if (post.ctaLink) {
        await this.enqueueCtaReply(postId, accountId)
      }
    } catch (err) {
      this.logger.warn(`Failed to enqueue CTA reply for post ${postId}: ${err.message}`)
    }

    await this.enqueuePostMetrics(postId, accountId)
    return {
      success: true,
      threadsPostId: publishedPostId,
      permalink,
    }
  }

  /**
   * Publish a CAROUSEL post:
   * 1. create a child container for each media item (IMAGE/VIDEO)
   * 2. wait until ALL children are FINISHED
   * 3. create parent CAROUSEL container with `children` ids + text/params
   * 4. publish the parent
   */
  private async doPublishCarousel(
    post: {
      text: string
      mediaUrls: string[]
      topicTag?: string | null
      locationId?: string | null
      locationName?: string | null
      pollOptions?: string[] | null
      textEntities?: any
      ctaLink?: unknown
      ctaStyle?: string | null
    },
    postId: string,
    accountId: string,
    threadsUserId: string,
    accessToken: string,
  ): Promise<any> {
    const childContainers: string[] = []

    for (const mediaUrl of post.mediaUrls) {
      const mediaType = mediaTypeFromUrl(mediaUrl)
      const child = await this.threadsClient.createContainer(
        threadsUserId,
        accessToken,
        {
          mediaType,
          mediaUrl,
        },
      )
      childContainers.push(child.id)
      this.logger.log(`Carousel child ${child.id} created for ${mediaUrl}`)
    }

    await Promise.all(
      childContainers.map((childId) => this.expectMediaFinished(childId, accessToken)),
    )

    const apiTextEntities = this.toApiTextEntities(post.textEntities)
    const parentContainer = await this.threadsClient.createContainer(
      threadsUserId,
      accessToken,
      {
        mediaType: 'CAROUSEL',
        children: childContainers,
        text: post.text.length > 0 ? post.text : undefined,
        ...(post.topicTag && { topicTag: post.topicTag }),
        ...(post.locationId && { locationId: post.locationId }),
        ...(apiTextEntities && apiTextEntities.length > 0 && { textEntities: apiTextEntities }),
      },
    )

    const published = await this.threadsClient.publishContainer(
      threadsUserId,
      accessToken,
      parentContainer.id,
    )

    let permalink = published.permalink
    if (!permalink) {
      try {
        const postDetail = await this.threadsClient.getPost(
          published.id,
          accessToken,
        )
        permalink = postDetail.permalink
      } catch {}
    }

    await this.prisma.post.update({
      where: { id: postId },
      data: {
        status: 'PUBLISHED',
        threadsPostId: published.id,
        permalink,
        publishedAt: new Date(),
      },
    })

    await this.prisma.scheduledPost.updateMany({
      where: { postId },
      data: { status: 'COMPLETED' },
    })

    this.logger.log(`Carousel post ${postId} published successfully as ${published.id}`)

    try {
      // CTA auto-reply: link di-reply terpisah 23-43 menit
      if (post.ctaLink) {
        await this.enqueueCtaReply(postId, accountId)
      }
    } catch (err) {
      this.logger.warn(`Failed to enqueue CTA reply for post ${postId}: ${err.message}`)
    }

    await this.enqueuePostMetrics(postId, accountId)

    return {
      success: true,
      threadsPostId: published.id,
      carouselChildIds: childContainers,
      permalink,
    }
  }

  /** Enqueue analytics post (immediate + 30m) — satu sumber, dipakai doPublish & doPublishCarousel. */
  private async enqueuePostMetrics(postId: string, accountId: string): Promise<void> {
    try {
      await this.analyticsQueue.add(
        'analytics-fetch',
        { type: 'post', postId, accountId },
        {
          priority: 1,
          attempts: 3,
          backoff: { type: 'exponential', delay: 60_000 },
          removeOnComplete: true,
          removeOnFail: true,
        },
      )
      await this.analyticsQueue.add(
        'analytics-fetch',
        { type: 'post', postId, accountId },
        {
          priority: 1,
          delay: 30 * 60_000,
          jobId: `post-metrics-${postId}-30m`,
          attempts: 3,
          backoff: { type: 'exponential', delay: 60_000 },
          removeOnComplete: true,
          removeOnFail: true,
        },
      )
    } catch (err) {
      this.logger.warn(`Failed to enqueue analytics for post ${postId}: ${err.message}`)
    }
  }

  /** Poll a single container until FINISHED; throw if it errors or times out. */
  private async expectMediaFinished(
    containerId: string,
    accessToken: string,
  ): Promise<void> {
    const status = await this.pollMediaStatus(containerId, accessToken)
    if (status === 'ERROR') {
      throw new Error(`Media processing failed for container ${containerId}`)
    }
    if (status === 'TIMEOUT') {
      throw new Error(`Media processing timed out for container ${containerId}`)
    }
  }

  /** Enqueue CTA auto-reply: jeda acak 23-43 menit setelah publish, jobId stabil anti-dobel. */
  private async enqueueCtaReply(postId: string, accountId: string): Promise<void> {
    const delay = (23 + Math.floor(Math.random() * (43 - 23 + 1))) * 60_000
    await this.publishQueue.add(
      'cta-reply',
      { type: 'cta-reply', postId, accountId, userId: '' },
      {
        delay,
        jobId: `cta-reply-${postId}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 60_000 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    )
    this.logger.log(`CTA reply for post ${postId} scheduled in ${Math.round(delay / 60_000)} min`)
  }

  /**
   * CTA auto-reply: post 1 kalimat CTA (LLM, voice persona) + link sebagai REPLY
   * ke post yang sudah terbit (reply_to_id) — strategi "link in comments" agar
   * reach post utama tidak terpengaruh (post ber-link ±35% lebih rendah reach).
   */
  private async handleCtaReply(postId: string, accountId: string) {
    const post = await this.prisma.post.findUnique({ where: { id: postId } })
    if (!post || !post.threadsPostId || !post.ctaLink) {
      this.logger.warn(`cta-reply: post ${postId} missing threadsPostId/ctaLink, skipping`)
      return { skipped: 'missing_data' }
    }
    if (post.status !== 'PUBLISHED') {
      this.logger.warn(`cta-reply: post ${postId} not PUBLISHED, skipping`)
      return { skipped: 'not_published' }
    }

    const account = await this.prisma.account.findUnique({ where: { id: accountId } })
    if (!account || account.threadsTokenStatus !== 'VALID') {
      this.logger.warn(`cta-reply: account ${accountId} not VALID, skipping`)
      return { skipped: 'account_invalid' }
    }

    const isBio = post.ctaStyle === 'bio'
    const cta = post.ctaLink as unknown as CtaLink
    if (!cta || (!cta.url && !isBio)) {
      this.logger.warn(`cta-reply: post ${postId} has empty ctaLink, skipping`)
      return { skipped: 'empty_cta' }
    }


    const accessToken = this.encryption.decrypt(account.accessToken)

    // Rate Meta
    const limit = await this.publishLimitPort.getRemaining(account.providerAccountId, account.accessToken)
    if (limit.remaining <= 0) {
      this.logger.warn(`cta-reply: publishing limit reached (${limit.remaining}), skipping`)
      return { skipped: 'publishing_limit' }
    }

    // Teks CTA via use case (prompt + disclosure + fallback — compliance teruji, ADR-0012)
    const persona = post.automationId
      ? await this.prisma.aiPersona.findFirst({
          where: { automations: { some: { id: post.automationId } } },
        })
      : null
    const replyText = await this.ctaReplyUseCase.generate({
      post: { text: post.text, ctaStyle: post.ctaStyle, ctaLink: post.ctaLink, automationId: post.automationId },
      persona: persona ? { language: persona.language } : null,
    })

    // Buat container text sebagai REPLY ke post utama
    const container = await this.threadsClient.createContainer(account.providerAccountId, accessToken, {
      mediaType: 'TEXT',
      text: replyText,
      replyToId: post.threadsPostId,
    })

    const published = await this.threadsClient.publishContainer(
      account.providerAccountId,
      accessToken,
      container.id,
    )

    // Log LLM (source ai-reply)
    await this.prisma.lLMGenerationLog.create({
      data: {
        userId: account.userId,
        prompt: `CTA reply for post ${postId} (${cta.title})`,
        generatedText: replyText,
        model: 'cta-reply',
        source: 'ai-reply',
      },
    }).catch((err: Error) => this.logger.warn(`Failed to log CTA reply: ${err.message}`))

    this.logger.log(
      `CTA reply published for post ${postId}: "${replyText.slice(0, 80)}" (reply id ${published.id})`,
    )
    return { success: true, replyText, replyId: published.id }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, err: Error) {
    const errorInfo = parseThreadsApiError(err)
    if (errorInfo.isTokenExpired) {
      this.logger.error(`Job ${job.id} failed (token expired, will not retry): ${errorInfo.message}`)
    } else {
      this.logger.error(`Job ${job.id} failed (will retry): ${errorInfo.message}`)
    }
  }
}
