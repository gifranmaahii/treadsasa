import { Injectable, Logger, ForbiddenException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PrismaService } from '../../config/database/prisma.service'

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name)

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  /**
   * Verify incoming webhook from Meta (GET request with challenge)
   */
  verifyWebhook(
    mode: string,
    verifyToken: string,
    challenge: string,
  ): string {
    const webhookVerifyToken = this.config.get<string>(
      'THREADS_WEBHOOK_VERIFY_TOKEN',
      'threadsage-webhook-token',
    )

    if (mode === 'subscribe' && verifyToken === webhookVerifyToken) {
      this.logger.log('Webhook verified successfully')
      return challenge
    }

    throw new ForbiddenException('Webhook verification failed')
  }

  /**
   * Handle incoming webhook event from Meta
   */
  async handleEvent(body: any) {
    this.logger.debug(`Webhook event received: ${JSON.stringify(body).slice(0, 200)}...`)

    try {
      const entries = body?.entry || []
      for (const entry of entries) {
        const changes = entry?.changes || []
        for (const change of changes) {
          await this.processChange(change, entry)
        }
      }
    } catch (err) {
      this.logger.error(`Webhook processing error: ${err.message}`)
    }

    // Always return 200 to acknowledge receipt
    return { success: true }
  }

  private async processChange(change: any, entry: any) {
    const field = change.field
    const value = change.value || {}

    // Map the change to an event type
    let eventType: string
    let accountId: string | null = null
    let userId: string | null = null

    switch (field) {
      case 'replies':
        eventType = 'reply'
        // Find the account by threads user ID
        if (value.from?.id) {
          const account = await this.prisma.account.findFirst({
            where: { providerAccountId: value.from.id },
            select: { id: true, userId: true },
          })
          if (account) {
            accountId = account.id
            userId = account.userId
          }
        }
        break
      case 'mentions':
        eventType = 'mention'
        if (value.mentioned_media_product_id) {
          const account = await this.prisma.account.findFirst({
            where: { providerAccountId: value.mentioned_media_product_id },
            select: { id: true, userId: true },
          })
          if (account) {
            accountId = account.id
            userId = account.userId
          }
        }
        break
      case 'follows':
        eventType = 'follow'
        // Resolve akun target (entry.id = akun yang menerima event)
        if (entry?.id) {
          const account = await this.prisma.account.findFirst({
            where: { providerAccountId: entry.id },
            select: { id: true, userId: true },
          })
          if (account) {
            accountId = account.id
            userId = account.userId
          }
        }
        break
      case 'status_updates':
        eventType = 'status_update'
        if (entry?.id) {
          const account = await this.prisma.account.findFirst({
            where: { providerAccountId: entry.id },
            select: { id: true, userId: true },
          })
          if (account) {
            accountId = account.id
            userId = account.userId
          }
        }
        break
      default:
        eventType = 'unknown'
    }

    if (eventType === 'unknown') {
      this.logger.warn(`Unknown webhook change field: ${String(field)} (entry ${entry?.id ?? '-'})`)
    }

    // If we found the user/account, create webhook event record
    if (accountId && userId) {
      await this.prisma.webhookEvent.create({
        data: {
          userId,
          accountId,
          eventType,
          body: change,
        },
      }).catch((err) => {
        this.logger.warn(`Failed to store webhook event: ${err.message}`)
      })
    } else {
      this.logger.warn(
        `Webhook ${eventType} tanpa akun ter-resolve (field ${String(field)}, entry ${entry?.id ?? '-'}) — tidak disimpan`,
      )
    }
  }

  /**
   * List recent webhook events for a user
   */
  async getEvents(
    userId: string,
    page = 1,
    limit = 20,
    processed?: boolean,
  ) {
    const where: any = { userId }
    if (processed !== undefined) {
      where.processed = processed
    }

    const [data, total] = await Promise.all([
      this.prisma.webhookEvent.findMany({
        where,
        select: {
          id: true,
          eventType: true,
          body: true,
          processed: true,
          createdAt: true,
          account: {
            select: {
              id: true,
              threadsUsername: true,
              threadsName: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.webhookEvent.count({ where }),
    ])

    return {
      data,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    }
  }
}
