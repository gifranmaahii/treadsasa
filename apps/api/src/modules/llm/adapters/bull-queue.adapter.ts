import { Injectable } from '@nestjs/common'
import { InjectQueue } from '@nestjs/bullmq'
import { Queue } from 'bullmq'
import { QueuePort, type EnqueuePublishInput, type EnqueueRunSlotInput } from '../ports'
import { shouldCancelJob } from '../../../workers/job-cancel'
import { PrismaService } from '../../../config/database/prisma.service'

/**
 * Implementasi QueuePort via BullMQ (queue ai-automation + post-publish).
 * cancelJobs memakai shouldCancelJob() agar konsisten dgn worker/service lama.
 */
@Injectable()
export class BullQueueAdapter extends QueuePort {
  constructor(
    @InjectQueue('ai-automation') private readonly automationQueue: Queue,
    @InjectQueue('post-publish') private readonly publishQueue: Queue,
    @InjectQueue('analytics-fetch') private readonly analyticsQueue: Queue,
    private readonly prisma: PrismaService,
  ) {
    super()
  }

  async enqueuePublish(input: EnqueuePublishInput): Promise<string | undefined> {
    const delay = Math.max(0, input.scheduledAt.getTime() - Date.now())
    const job = await this.publishQueue.add(
      'publish:auto',
      { postId: input.postId, accountId: input.accountId, userId: input.userId },
      {
        delay,
        jobId: `publish-${input.postId}`,
        removeOnComplete: true,
        removeOnFail: true,
        attempts: 3,
      },
    )
    return job.id as string | undefined
  }

  async enqueueRefill(
    automation: { id: string; accountId: string; timezone: string },
    delayMs = 0,
  ): Promise<string | undefined> {
    // jobId kanonik `ai-refill-{accountId}-{dateKey}` (stabil per tanggal, anti-dobel)
    // + data.accountId wajib utk withAccountLock di worker.
    const dateFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: automation.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    const dateKey = dateFmt.format(new Date(Date.now() + delayMs))
    const job = await this.automationQueue.add(
      'refill',
      { type: 'refill', accountId: automation.accountId, automationId: automation.id },
      {
        jobId: `ai-refill-${automation.accountId}-${dateKey}`,
        delay: delayMs,
        removeOnComplete: true,
        removeOnFail: true,
        attempts: 3,
      },
    )
    return job.id as string | undefined
  }

  async enqueuePublishNow(postId: string, accountId: string, userId: string): Promise<string | undefined> {
    const job = await this.publishQueue.add(
      'publish:now',
      { postId, accountId, userId },
      { jobId: `publish-now-${postId}`, attempts: 3, removeOnComplete: true, removeOnFail: true },
    )
    return job.id as string | undefined
  }

  async enqueueTrending(personaId: string): Promise<boolean> {
    const date = new Date().toISOString().slice(0, 10)
    const jobId = `trending-${personaId}-${date}`
    const job = await this.automationQueue
      .add('trending', { type: 'trending', personaId }, { jobId, attempts: 2, removeOnComplete: true, removeOnFail: true, priority: 5 })
      .catch(() => null)
    return !!job
  }

  async enqueueAnalytics(accountId: string, delayMs = 0): Promise<string | undefined> {
    const dateFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    const dateKey = dateFmt.format(new Date(Date.now() + delayMs))
    const job = await this.automationQueue.add(
      'analytics',
      { type: 'analytics', accountId },
      {
        jobId: `analytics-daily-${accountId}-${dateKey}`,
        delay: delayMs,
        removeOnComplete: true,
        removeOnFail: true,
        attempts: 3,
      },
    )
    return job.id as string | undefined
  }

  async enqueueAnalyticsPost(postId: string, accountId: string): Promise<void> {
    await this.analyticsQueue.add(
      'post',
      { type: 'post', postId, accountId },
      {
        priority: 1,
        attempts: 3,
        backoff: { type: 'exponential', delay: 60_000 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    )
  }

  async enqueueRunSlot(input: EnqueueRunSlotInput): Promise<void> {
    await this.automationQueue
      .add(
        'run-slot',
        {
          type: 'run-slot',
          accountId: input.accountId,
          automationId: input.automationId,
          slotTime: input.slotTime,
          slotIndex: input.slotIndex,
        },
        {
          jobId: input.jobId,
          delay: input.delay,
          removeOnComplete: true,
          removeOnFail: true,
          attempts: 3,
          priority: 5,
        },
      )
      .catch(() => undefined)
  }

  async enqueueLearning(
    automation: { accountId: string; timezone: string },
    delayMs = 0,
  ): Promise<string | undefined> {
    const dateFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: automation.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    const dateKey = dateFmt.format(new Date(Date.now() + delayMs))
    const job = await this.automationQueue.add(
      'learning-daily',
      { type: 'learning-daily', accountId: automation.accountId },
      {
        jobId: `ai-learning-${automation.accountId}-${dateKey}`,
        delay: delayMs,
        removeOnComplete: true,
        removeOnFail: true,
        attempts: 3,
      },
    )
    return job.id as string | undefined
  }

  async cancelJobs(accountId: string): Promise<number> {
    const automationIds = new Set(
      (await this.prisma.aiAutomation.findMany({
        where: { accountId },
        select: { id: true },
      })).map((a) => a.id),
    )
    const jobs = await this.automationQueue.getJobs([
      'waiting',
      'delayed',
      'active',
      'prioritized',
    ])
    let removed = 0
    for (const job of jobs) {
      if (
        shouldCancelJob({
          id: String(job.id),
          data: job.data,
          accountId,
          automationIds,
        })
      ) {
        await job.remove()
        removed++
      }
    }
    return removed
  }

  async removePublishJob(postId: string): Promise<void> {
    await this.publishQueue.remove(`publish-${postId}`).catch(() => undefined)
  }
}
