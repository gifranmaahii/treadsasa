import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  Logger,
} from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import { AuthService } from './auth.service'
import { AppRegistryPort } from './app-registry.port'
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard'
import { CurrentUser } from '../../common/decorators/current-user.decorator'
import { Public } from '../../common/decorators/public.decorator'
import { RegisterDto } from './dto/register.dto'
import { LoginDto } from './dto/login.dto'
import { LinkThreadsDto } from './dto/link-threads.dto'

@Throttle({ default: { limit: 10, ttl: 60_000 } })
@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name)

  constructor(
    private authService: AuthService,
    private appRegistry: AppRegistryPort,
  ) {}

  @Public()
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto.email, dto.password, dto.name)
  }

  @Public()
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto.email, dto.password)
  }

  /**
   * Initiate Meta OAuth flow — generate authorization URL with signed state.
   * Multi-app (ADR-0016): nextApp() rotasi round-robin; state membawa appIndex
   * agar callback exchange code dgn app yang sama.
   */
  @Get('threads')
  @UseGuards(JwtAuthGuard)
  async authorize(@CurrentUser('id') userId: string) {
    const app = await this.appRegistry.nextApp()
    const state = this.authService.signState(userId, app.index)
    const redirectUri = `${process.env.NEXTAUTH_URL}/api/auth/threads/callback`
    const scopes =
      process.env.THREADS_SCOPES ||
      'threads_basic,threads_content_publish,threads_read_replies,threads_manage_replies,threads_manage_insights'

    const authUrl = new URL('https://threads.net/oauth/authorize')
    authUrl.searchParams.set('client_id', app.id)
    authUrl.searchParams.set('redirect_uri', redirectUri)
    authUrl.searchParams.set('scope', scopes)
    authUrl.searchParams.set('response_type', 'code')
    authUrl.searchParams.set('state', state)

    this.logger.log(`OAuth URL generated: app#${app.index + 1} (${app.id.slice(0, 6)}…)`)

    return { url: authUrl.toString() }
  }

  /**
   * OAuth callback — verify signed state, exchange code, redirect to settings
   */
  @Public()
  @Get('threads/callback')
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
  ) {
    const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000'

    const payload = this.authService.verifyState(state)
    if (!payload) {
      return { redirectUrl: `${baseUrl}/settings?error=invalid_state` }
    }

    try {
      await this.authService.handleOAuthCallback(code, payload.userId, payload.appIndex)
      return { redirectUrl: `${baseUrl}/settings?connected=1` }
    } catch (err) {
      this.logger.error(`OAuth callback failed: ${(err as Error).message}`)
      return { redirectUrl: `${baseUrl}/settings?error=oauth_failed` }
    }
  }

  /**
   * Link existing Threads token to a user account (used by NextAuth after OAuth login).
   * Fetches profile from Meta if profile fields are not provided.
   */
  @Post('threads/link')
  @UseGuards(JwtAuthGuard)
  async linkThreadsAccount(
    @Body() dto: LinkThreadsDto,
    @CurrentUser('id') userId: string,
  ) {
    const secret = await this.appRegistry.getClientSecret()
    const longLived = await this.authService.exchangeForLongLivedToken(dto.accessToken, secret)

    let username = dto.username
    let name = dto.name
    let image = dto.image

    if (!username || !name) {
      try {
        const profile = await this.authService.fetchProfile(
          longLived.access_token,
          dto.threadsId,
        )
        username = username ?? profile.username
        name = name ?? profile.name
        image = image ?? profile.threads_profile_picture_url
      } catch {
        // Proceed with provided fields if profile fetch fails
      }
    }

    return this.authService.upsertAccountFromTokens(userId, {
      accessToken: longLived.access_token,
      threadsUserId: dto.threadsId,
      expiresIn: longLived.expires_in,
      username,
      name,
      image,
    })
  }

  /**
   * Disconnect Threads account
   */
  @Delete('threads/disconnect/:accountId')
  @UseGuards(JwtAuthGuard)
  disconnect(
    @Param('accountId') accountId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.authService.disconnect(accountId, userId)
  }

  /**
   * Get current session + linked accounts
   */
  @Get('session')
  @UseGuards(JwtAuthGuard)
  session(@CurrentUser('id') userId: string) {
    return this.authService.getSession(userId)
  }
}
