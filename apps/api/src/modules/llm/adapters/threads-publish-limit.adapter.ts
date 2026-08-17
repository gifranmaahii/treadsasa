import { Injectable } from '@nestjs/common'
import { EncryptionService } from '../../auth/encryption.service'
import { ThreadsClient } from '../../threads/threads.client'
import { PublishLimitPort } from '../ports'

/** Adapter cek rate limit publishing Meta (decrypt token + ThreadsClient). */
@Injectable()
export class ThreadsPublishLimitAdapter extends PublishLimitPort {
  constructor(
    private readonly encryption: EncryptionService,
    private readonly threadsClient: ThreadsClient,
  ) {
    super()
  }

  async getRemaining(
    providerAccountId: string,
    accessTokenEncrypted: string,
  ): Promise<{ remaining: number }> {
    const accessToken = this.encryption.decrypt(accessTokenEncrypted)
    const limit = await this.threadsClient.getPublishingLimit(providerAccountId, accessToken)
    return { remaining: limit.remaining }
  }
}
