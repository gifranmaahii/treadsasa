import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  Req,
  UseGuards,
} from '@nestjs/common'
import { createHmac, timingSafeEqual } from 'crypto'
import { ConfigService } from '@nestjs/config'
import { ForbiddenException } from '@nestjs/common'
import { WebhooksService } from './webhooks.service'
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard'
import { CurrentUser } from '../../common/decorators/current-user.decorator'
import { Public } from '../../common/decorators/public.decorator'
import { Request } from 'express'

@Controller('webhooks')
export class WebhooksController {
  constructor(
    private webhooksService: WebhooksService,
    private config: ConfigService,
  ) {}

  /**
   * Meta webhook verification (GET) — Meta sends challenge
   */
  @Public()
  @Get('threads')
  verify(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') verifyToken: string,
    @Query('hub.challenge') challenge: string,
  ): string {
    return this.webhooksService.verifyWebhook(mode, verifyToken, challenge)
  }

  /**
   * Meta webhook event handler (POST) — incoming events
   */
  @Public()
  @Post('threads')
  handleEvent(@Body() body: any, @Req() req: Request) {
    this.verifyHmac(req)
    return this.webhooksService.handleEvent(body)
  }

  /** Verifikasi X-Hub-Signature-256 (HMAC-SHA256 app secret). Dev: bila secret kosong → skip + warn. */
  private verifyHmac(req: Request) {
    const secret = this.config.get<string>('THREADS_WEBHOOK_SECRET', '')
    if (!secret) return
    const signature = (req.headers['x-hub-signature-256'] as string) ?? ''
    const expected = `sha256=${createHmac('sha256', secret).update(JSON.stringify(req.body)).digest('hex')}`
    const a = Buffer.from(signature)
    const b = Buffer.from(expected)
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new ForbiddenException('Invalid webhook signature')
    }
  }

  /**
   * List recent webhook events (authenticated)
   */
  @Get('events')
  @UseGuards(JwtAuthGuard)
  getEvents(
    @CurrentUser('id') userId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('processed') processed?: string,
  ) {
    return this.webhooksService.getEvents(
      userId,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20,
      processed === 'true' ? true : processed === 'false' ? false : undefined,
    )
  }
}
