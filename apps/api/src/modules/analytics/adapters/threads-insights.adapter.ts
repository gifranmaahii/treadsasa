import { Injectable } from '@nestjs/common'
import { ThreadsClient } from '../../threads/threads.client'
import { EncryptionService } from '../../auth/encryption.service'
import { AnalyticsInsightsPort } from '../ports'

/** Adapter insight Threads — decrypt token + delegasi ThreadsClient. */
@Injectable()
export class ThreadsInsightsAdapter extends AnalyticsInsightsPort {
  constructor(
    private readonly threadsClient: ThreadsClient,
    private readonly encryption: EncryptionService,
  ) {
    super()
  }

  private token(encrypted: string): string {
    return this.encryption.decrypt(encrypted)
  }

  getAccountInsights(providerAccountId: string, accessToken: string, _metrics?: string, since?: string, until?: string) {
    return this.threadsClient.getAccountInsights(providerAccountId, this.token(accessToken), undefined, since, until)
  }

  listPosts(providerAccountId: string, accessToken: string, limit?: number) {
    return this.threadsClient.listPosts(providerAccountId, this.token(accessToken), limit)
  }

  getPostInsights(_providerAccountId: string, accessToken: string, mediaId: string, metrics?: string[]) {
    return this.threadsClient.getPostInsights(mediaId, this.token(accessToken), metrics?.join(',') ?? undefined)
  }
}
