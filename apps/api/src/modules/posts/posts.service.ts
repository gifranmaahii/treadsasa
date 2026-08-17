import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common'
import { PrismaService } from '../../config/database/prisma.service'
import { QueuePort } from '../llm/ports'
import { InjectQueue } from '@nestjs/bullmq'
import { Queue } from 'bullmq'
import { PostStatus } from '@prisma/client'
import { THREADS_LIMITS } from '@threadsage/shared'
import { validatePostDraft } from './post-validation'

export interface CreatePostDto {
  text: string
  accountId: string
  mediaIds?: string[]
  status?: PostStatus
  scheduledAt?: string
  // ── Advanced composer fields ──
  topicTag?: string
  locationId?: string
  locationName?: string
  pollOptions?: string[]
  textEntities?: Array<{ offset: number; length: number; entityType: string }>
  gifAttachment?: { gif_id: string; provider: string; previewUrl?: string; title?: string }
  threadId?: string
  threadIndex?: number
}

export interface UpdatePostDto {
  text?: string
  mediaIds?: string[]
  status?: PostStatus
  scheduledAt?: string
  accountId?: string
  // ── Advanced composer fields ──
  topicTag?: string
  locationId?: string
  locationName?: string
  pollOptions?: string[]
  textEntities?: Array<{ offset: number; length: number; entityType: string }>
  gifAttachment?: { gif_id: string; provider: string; previewUrl?: string; title?: string }
  threadId?: string
  threadIndex?: number
}

@Injectable()
export class PostsService {
  private readonly logger = new Logger(PostsService.name)

  constructor(
    private prisma: PrismaService,
    private queuePort: QueuePort,
    @InjectQueue('post-publish') private publishQueue: Queue,
  ) {}

  async findAll(
    userId: string,
    params: {
      page?: number
      limit?: number
      status?: PostStatus
      accountId?: string
      sortBy?: string
      sortOrder?: 'asc' | 'desc'
    } = {},
  ) {
    const page = params.page || 1
    const limit = params.limit || 20
    const skip = (page - 1) * limit

    const where: any = { userId }

    if (params.status) {
      where.status = params.status
    }

    if (params.accountId) {
      where.accountId = params.accountId
    }

    const sortField = params.sortBy || 'createdAt'
    const sortDir = params.sortOrder || 'desc'

    const [data, total] = await Promise.all([
      this.prisma.post.findMany({
        where,
        include: {
          account: {
            select: {
              id: true,
              threadsUsername: true,
              threadsName: true,
            },
          },
          media: {
            include: {
              media: {
                select: {
                  id: true,
                  url: true,
                  thumbnailUrl: true,
                  mimeType: true,
                },
              },
            },
            orderBy: { order: 'asc' },
          },
          scheduledPost: true,
        },
        orderBy: { [sortField]: sortDir },
        skip,
        take: limit,
      }),
      this.prisma.post.count({ where }),
    ])

    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    }
  }

  async findOne(id: string, userId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id, userId },
      include: {
        account: {
          select: {
            id: true,
            threadsUsername: true,
            threadsName: true,
            threadsImage: true,
          },
        },
        media: {
          include: {
            media: {
              select: {
                id: true,
                url: true,
                thumbnailUrl: true,
                mimeType: true,
                filename: true,
              },
            },
          },
          orderBy: { order: 'asc' },
        },
        scheduledPost: true,
      },
    })

    if (!post) {
      throw new NotFoundException('Post not found')
    }

    return post
  }

  async create(userId: string, dto: CreatePostDto) {
    // Validasi draft (satu sumber, ADR-0011)
    validatePostDraft(dto)

    // Validate account belongs to user
    const account = await this.prisma.account.findFirst({
      where: { id: dto.accountId, userId },
    })
    if (!account) {
      throw new NotFoundException('Account not found')
    }


    // Validate media IDs if provided
    let mediaUrls: string[] = []
    if (dto.mediaIds && dto.mediaIds.length > 0) {
      const mediaItems = await this.prisma.media.findMany({
        where: {
          id: { in: dto.mediaIds },
          userId,
        },
      })
      mediaUrls = mediaItems.map((m) => m.url)
    }

    const post = await this.prisma.post.create({
      data: {
        text: dto.text,
        accountId: dto.accountId,
        userId,
        status: dto.status || 'DRAFT',
        mediaUrls,
        topicTag: dto.topicTag,
        locationId: dto.locationId,
        locationName: dto.locationName,
        pollOptions: dto.pollOptions,
        textEntities: dto.textEntities,
        gifAttachment: dto.gifAttachment,
        threadId: dto.threadId,
        threadIndex: dto.threadIndex,

      },
      include: {
        account: {
          select: { id: true, threadsUsername: true, threadsName: true },
        },
        media: {
          include: {
            media: { select: { id: true, url: true, thumbnailUrl: true, mimeType: true } },
          },
        },
        scheduledPost: true,
      },
    })

    // Create PostMedia relations if mediaIds provided
    if (dto.mediaIds && dto.mediaIds.length > 0) {
      await this.prisma.postMedia.createMany({
        data: dto.mediaIds.map((mediaId, index) => ({
          postId: post.id,
          mediaId,
          order: index,
        })),
      })
    }

    // If status is SCHEDULED, add to publish queue
    if (post.status === 'SCHEDULED' && dto.scheduledAt) {
      await this.addToPublishQueue(post.id, dto.accountId, dto.scheduledAt, userId)
    }

    return this.findOne(post.id, userId)
  }

  async update(id: string, userId: string, dto: UpdatePostDto) {
    const post = await this.prisma.post.findFirst({
      where: { id, userId },
      include: { scheduledPost: true },
    })

    if (!post) {
      throw new NotFoundException('Post not found')
    }

    if (post.status === 'PUBLISHED' || post.status === 'PUBLISHING') {
      throw new BadRequestException('Cannot update a published or publishing post')
    }

    // Validasi draft (satu sumber, ADR-0011)
    validatePostDraft(dto)

    // Update media if provided
    if (dto.mediaIds) {
      const mediaItems = await this.prisma.media.findMany({
        where: {
          id: { in: dto.mediaIds },
          userId,
        },
      })

      // Delete existing PostMedia relations
      await this.prisma.postMedia.deleteMany({ where: { postId: id } })

      // Create new PostMedia relations
      await this.prisma.postMedia.createMany({
        data: dto.mediaIds.map((mediaId, index) => ({
          postId: id,
          mediaId,
          order: index,
        })),
      })
    }

    const mediaUrlsSync = dto.mediaIds
      ? (await this.prisma.media.findMany({ where: { id: { in: dto.mediaIds }, userId }, select: { url: true } })).map(
          (m) => m.url,
        )
      : undefined

    const updated = await this.prisma.post.update({
      where: { id },
      data: {
        ...(dto.text && { text: dto.text }),
        ...(dto.status && { status: dto.status }),
        ...(mediaUrlsSync !== undefined && { mediaUrls: mediaUrlsSync }),
        ...(dto.topicTag !== undefined && { topicTag: dto.topicTag }),
        ...(dto.locationId !== undefined && { locationId: dto.locationId }),
        ...(dto.locationName !== undefined && { locationName: dto.locationName }),
        ...(dto.pollOptions !== undefined && { pollOptions: dto.pollOptions }),
        ...(dto.textEntities !== undefined && { textEntities: dto.textEntities }),
        ...(dto.gifAttachment !== undefined && { gifAttachment: dto.gifAttachment }),
        ...(dto.threadId !== undefined && { threadId: dto.threadId }),
        ...(dto.threadIndex !== undefined && { threadIndex: dto.threadIndex }),
      },
    })

    // Handle scheduled post update
    if (dto.status === 'DRAFT' && post.scheduledPost) {
      await this.prisma.scheduledPost.delete({
        where: { postId: id },
      })
    }

    // Re-enqueue publish saat status → SCHEDULED (parity create, ADR-0011)
    if (dto.status === 'SCHEDULED' && dto.scheduledAt) {
      await this.addToPublishQueue(id, dto.accountId ?? post.accountId, dto.scheduledAt, userId)
    }

    return this.findOne(id, userId)
  }

  async remove(id: string, userId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id, userId },
      include: { scheduledPost: true },
    })

    if (!post) {
      throw new NotFoundException('Post not found')
    }

    if (post.status === 'PUBLISHED') {
      throw new BadRequestException(
        'Cannot delete a published post. Use DELETE from Threads first.',
      )
    }

    // Remove scheduled job if exists
    if (post.scheduledPost?.jobId) {
      try {
        await this.publishQueue.remove(post.scheduledPost.jobId)
      } catch (err) {
        this.logger.warn(`Failed to remove job ${post.scheduledPost.jobId}: ${err.message}`)
      }
    }

    await this.prisma.post.delete({ where: { id } })
    return { success: true }
  }

  async publish(id: string, userId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id, userId },
      include: { scheduledPost: true },
    })

    if (!post) {
      throw new NotFoundException('Post not found')
    }

    if (post.status === 'PUBLISHED') {
      throw new ConflictException('Post is already published')
    }

    // Update status to PUBLISHING
    await this.prisma.post.update({
      where: { id },
      data: { status: 'PUBLISHING' },
    })

    // If scheduled, remove from queue and delete scheduled post record
    if (post.scheduledPost?.jobId) {
      try {
        await this.publishQueue.remove(post.scheduledPost.jobId)
      } catch (err) {
        this.logger.warn(`Failed to remove job ${post.scheduledPost.jobId}: ${err.message}`)
      }
    }

    // Add to publish queue for immediate processing (via QueuePort — satu jalur, ADR-0015)
    const jobId = await this.queuePort.enqueuePublishNow(id, post.accountId, userId)

    return {
      success: true,
      message: 'Publishing started',
      jobId: jobId,
    }
  }

  async schedule(id: string, userId: string, scheduledAt: string) {
    const post = await this.prisma.post.findFirst({
      where: { id, userId },
      include: { scheduledPost: true },
    })

    if (!post) {
      throw new NotFoundException('Post not found')
    }

    if (post.status === 'PUBLISHED') {
      throw new ConflictException('Post is already published')
    }

    const scheduledDate = new Date(scheduledAt)

    if (scheduledDate <= new Date()) {
      throw new BadRequestException('Scheduled time must be in the future')
    }

    // Cancel existing schedule if any
    if (post.scheduledPost?.jobId) {
      try {
        await this.publishQueue.remove(post.scheduledPost.jobId)
      } catch (err) {
        this.logger.warn(`Failed to remove job ${post.scheduledPost.jobId}: ${err.message}`)
      }
    }

    // Update post status + enqueue (helper tunggal — dedup delay/upsert/jobId, ADR-0014)
    await this.prisma.post.update({
      where: { id },
      data: { status: 'SCHEDULED' },
    })
    await this.addToPublishQueue(id, post.accountId, scheduledAt, userId)

    return {
      success: true,
      scheduledAt: scheduledDate.toISOString(),
    }
  }

  /**
   * Create a multi-segment thread (N posts with same threadId).
   * Segments are ordered by threadIndex.
   * Returns the first post (root) to be published; worker chains the rest.
   */
  private async addToPublishQueue(
    postId: string,
    accountId: string,
    scheduledAt: string,
    userId?: string,
  ) {
    const scheduledDate = new Date(scheduledAt)
    // Guard masa depan (parity schedule) — jadwal di masa lalu tidak boleh publish langsung
    if (scheduledDate.getTime() <= Date.now()) {
      throw new BadRequestException('Scheduled time must be in the future')
    }
    const delay = scheduledDate.getTime() - Date.now()

    // Upsert scheduledPost (postId unique) — DRAFT→SCHEDULED via update tanpa row lama TIDAK boleh 500
    const scheduled = await this.prisma.scheduledPost.upsert({
      where: { postId },
      create: {
        postId,
        userId: userId ?? (await this.prisma.post.findUnique({ where: { id: postId }, select: { userId: true } }))?.userId ?? '',
        accountId,
        scheduledAt: scheduledDate,
      },
      update: { scheduledAt: scheduledDate, status: 'PENDING' },
    })

    const jobId = await this.queuePort.enqueuePublish({ postId, accountId, userId: userId ?? '', scheduledAt: scheduledDate })

    await this.prisma.scheduledPost.update({
      where: { id: scheduled.id },
      data: { jobId: jobId ?? '' },
    })
  }
}
