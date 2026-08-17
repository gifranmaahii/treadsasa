import { Processor, WorkerHost, InjectQueue } from '@nestjs/bullmq'
import { Logger, OnApplicationBootstrap } from '@nestjs/common'
import { Job, Queue } from 'bullmq'
import { PrismaService } from '../config/database/prisma.service'
import { ThreadsClient } from '../modules/threads/threads.client'
import { EncryptionService } from '../modules/auth/encryption.service'
import { msUntilNextMidnight } from '../modules/llm/audience-timing'
import { isTokenExpiredRule } from './threads-api-error'
import { AnalyticsUseCase } from '../modules/analytics/usecases/analytics.usecase'
import { accountEngagementRate, postEngagementRatePercent, followersDelta as metricsFollowersDelta } from '../modules/analytics/metrics'

@Processor('analytics-fetch')
export class AnalyticsWorker extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(AnalyticsWorker.name)

  constructor(
    private prisma: PrismaService,
    private threadsClient: ThreadsClient,
    private encryption: EncryptionService,
    private analyticsUseCase: AnalyticsUseCase,
    @InjectQueue('analytics-fetch') private analyticsQueue: Queue,
  ) {
    super()
  }

  async onApplicationBootstrap() {
    this.logger.log('Checking for active accounts to enqueue daily analytics')
    try {
      const accounts = await this.prisma.account.findMany({
        where: { threadsTokenStatus: 'VALID' },
        select: { id: true },
      })
      for (const account of accounts) {
        await this.analyticsQueue.add('daily', {
          type: 'daily',
          accountId: account.id,
        }, {
          jobId: `analytics-daily-${account.id}`,
          removeOnComplete: true,
          removeOnFail: true,
        })
        this.logger.log(`Enqueued daily analytics for account ${account.id}`)
      }
      this.logger.log(`Enqueued daily analytics for ${accounts.length} active accounts`)
    } catch (err) {
      this.logger.error(`Failed to enqueue daily analytics: ${(err as Error).message}`)
    }
  }

  async process(job: Job<{
    accountId?: string
    userId?: string
    postId?: string
    type: 'daily' | 'post' | 'recent-posts'
  }>): Promise<any> {
    const { accountId, postId, type } = job.data

    if (type === 'daily' && accountId) {
      return this.analyticsUseCase.runDaily({ accountId })
    }

    if (type === 'post' && postId && accountId) {
      return this.analyticsUseCase.runPost(postId, accountId)
    }

    if (type === 'recent-posts' && accountId) {
      return this.analyticsUseCase.syncRecent(accountId)
    }

    throw new Error('Invalid job data')
  }

  /** Self-scheduling harian: enqueue analytics besok (delay sampai tengah malam tz; jobId per tanggal anti-dobel). */
  private async syncAccountProfile(
    account: {
      id: string
      providerAccountId: string
      threadsUsername: string | null
      threadsName: string | null
      threadsImage: string | null
    },
    accessToken: string,
  ) {
    try {
      const profile = await this.threadsClient.getProfile(account.providerAccountId, accessToken)
      const data: { threadsUsername?: string; threadsName?: string; threadsImage?: string } = {}
      const changed: string[] = []
      if (typeof profile.username === 'string' && profile.username && profile.username !== account.threadsUsername) {
        data.threadsUsername = profile.username
        changed.push(`username: ${account.threadsUsername ?? '-'} → ${profile.username}`)
      }
      if (typeof profile.name === 'string' && profile.name && profile.name !== account.threadsName) {
        data.threadsName = profile.name
        changed.push(`name: ${account.threadsName ?? '-'} → ${profile.name}`)
      }
      if (
        typeof profile.threads_profile_picture_url === 'string' &&
        profile.threads_profile_picture_url &&
        profile.threads_profile_picture_url !== account.threadsImage
      ) {
        data.threadsImage = profile.threads_profile_picture_url
        changed.push('profile picture changed')
      }
      if (changed.length > 0) {
        await this.prisma.account.update({ where: { id: account.id }, data })
        this.logger.log(`Account profile synced for ${account.id}: ${changed.join(', ')}`)
      }
    } catch (err) {
      this.logger.warn(`Profile sync failed for ${account.id}: ${(err as Error).message}`)
    }
  }


}
