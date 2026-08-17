import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common'
import { PrismaService } from '../../config/database/prisma.service'
import { AiAutomationSkipRepository, QueuePort } from '../llm/ports'
import { InjectQueue } from '@nestjs/bullmq'
import { Queue } from 'bullmq'

@Injectable()
export class ScheduleService {
  private readonly logger = new Logger(ScheduleService.name)

  constructor(
    private prisma: PrismaService,
    private skipRepo: AiAutomationSkipRepository,
    private queuePort: QueuePort,
    @InjectQueue('post-publish') private publishQueue: Queue,
  ) {}

  async findAll(
    userId: string,
    startDate?: string,
    endDate?: string,
    accountId?: string,
    statusFilter?: string[],
  ) {
    const where: any = { userId }

    if (accountId) {
      where.accountId = accountId
    }

    if (startDate || endDate) {
      where.scheduledAt = {}
      if (startDate) where.scheduledAt.gte = new Date(startDate)
      if (endDate) where.scheduledAt.lte = new Date(endDate)
    }

    where.status = { in: statusFilter ?? ['PENDING', 'PROCESSING'] }

    const items = await this.prisma.scheduledPost.findMany({
      where,
      include: {
        post: {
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
                  },
                },
              },
              orderBy: { order: 'asc' },
            },
          },
        },
      },
      orderBy: { scheduledAt: 'asc' },
    })
    const rows = items

    // Flatten media: post.media → PostMedia[] flat (FE baca media[0].url), bukan nested media[0].media.url
    for (const s of rows) {
      if (s.post?.media) {
        ;(s.post as { media: unknown }).media = (s.post.media as Array<{ media: unknown }>).map(
          (pm) => pm.media,
        )
      }
    }
    return rows
  }

  async findOne(id: string, userId: string) {
    const scheduled = await this.prisma.scheduledPost.findFirst({
      where: { id, userId },
      include: {
        post: {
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
                  },
                },
              },
              orderBy: { order: 'asc' },
            },
          },
        },
      },
    })

    if (!scheduled) {
      throw new NotFoundException('Scheduled post not found')
    }

    // Flatten media (sama seperti findAll)
    if (scheduled.post?.media) {
      ;(scheduled.post as { media: unknown }).media = scheduled.post.media.map((pm) => pm.media)
    }

    return scheduled
  }

  async reschedule(id: string, userId: string, scheduledAt: string) {
    const scheduled = await this.prisma.scheduledPost.findFirst({
      where: { id, userId },
    })

    if (!scheduled) {
      throw new NotFoundException('Scheduled post not found')
    }

    const newDate = new Date(scheduledAt)

    if (newDate <= new Date()) {
      throw new BadRequestException('Scheduled time must be in the future')
    }

    // Remove old job
    if (scheduled.jobId) {
      try {
        await this.publishQueue.remove(scheduled.jobId)
      } catch (err) {
        this.logger.warn(`Failed to remove job ${scheduled.jobId}: ${err.message}`)
      }
    }

    // Add new job (via QueuePort — satu jalur enqueue, ADR-0015)
    const jobId = await this.queuePort.enqueuePublish({
      postId: scheduled.postId,
      accountId: scheduled.accountId,
      userId,
      scheduledAt: newDate,
    })

    // Update DB
    return this.prisma.scheduledPost.update({
      where: { id },
      data: {
        scheduledAt: newDate,
        status: 'PENDING',
        jobId: jobId ?? null,
      },
    })
  }

  async cancel(id: string, userId: string) {
    const scheduled = await this.prisma.scheduledPost.findFirst({
      where: { id, userId },
      include: { post: { select: { automationId: true } } },
    })

    if (!scheduled) {
      throw new NotFoundException('Scheduled post not found')
    }

    // Remove job from queue
    if (scheduled.jobId) {
      try {
        await this.publishQueue.remove(scheduled.jobId)
      } catch (err) {
        this.logger.warn(`Failed to remove job ${scheduled.jobId}: ${err.message}`)
      }
    }

    // Update post status back to DRAFT
    await this.prisma.post.update({
      where: { id: scheduled.postId },
      data: { status: 'DRAFT' },
    })

    // Delete scheduled record
    await this.prisma.scheduledPost.delete({ where: { id } })

    // Post AI: catat skip slot agar refill tidak mengisi ulang slot yang di-cancel
    if (scheduled.post.automationId && scheduled.accountId) {
      try {
        await this.skipRepo.create({
          automationId: scheduled.post.automationId,
          accountId: scheduled.accountId,
          slotTime: scheduled.scheduledAt,
        })
        this.logger.log(
          `Recorded ai-automation skip for slot ${scheduled.scheduledAt.toISOString()} (post ${scheduled.postId})`,
        )
      } catch (err) {
        this.logger.warn(`Failed to record ai-automation skip: ${(err as Error).message}`)
      }
    }

    return { success: true }
  }

  async publishNow(id: string, userId: string) {
    const scheduled = await this.prisma.scheduledPost.findFirst({
      where: { id, userId },
    })

    if (!scheduled) {
      throw new NotFoundException('Scheduled post not found')
    }

    // Remove job
    if (scheduled.jobId) {
      try {
        await this.publishQueue.remove(scheduled.jobId)
      } catch (err) {
        this.logger.warn(`Failed to remove job ${scheduled.jobId}: ${err.message}`)
      }
    }

    // Delete scheduled record
    await this.prisma.scheduledPost.delete({ where: { id } })

    // Add immediate publish job (via QueuePort — satu jalur, ADR-0015)
    await this.queuePort.enqueuePublishNow(scheduled.postId, scheduled.accountId, userId)

    return {
      success: true,
      message: 'Post moved to publish queue',
    }
  }
}
