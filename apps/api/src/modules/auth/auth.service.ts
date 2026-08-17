import * as crypto from 'crypto'

import {
  Injectable,
  Logger,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectQueue } from '@nestjs/bullmq'
import axios from 'axios'
import * as bcrypt from 'bcrypt'
import { Queue } from 'bullmq'
import { PrismaService } from '../../config/database/prisma.service'
import { EncryptionService } from './encryption.service'
import { AppRegistryPort } from './app-registry.port'
import { isQuotaExhausted } from '../../workers/threads-api-error'

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name)
  private readonly SALT_ROUNDS = 12

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private encryption: EncryptionService,
    @InjectQueue('analytics-fetch') private analyticsQueue: Queue,
    private appRegistry: AppRegistryPort,
  ) {}

  /** Secret OAuth state — AUTH_SECRET || NEXTAUTH_SECRET, WAJIB ada (tanpa fallback kosong). */
  private getStateSecret(): string {
    const secret =
      this.config.get<string>('AUTH_SECRET') || this.config.get<string>('NEXTAUTH_SECRET') || ''
    if (!secret) throw new Error('AUTH_SECRET/NEXTAUTH_SECRET is required')
    return secret
  }

  signState(userId: string, appIndex = 0): string {
    const secret = this.getStateSecret()
    const payload = {
      userId,
      appIndex,
      nonce: crypto.randomBytes(16).toString('hex'),
      exp: Math.floor(Date.now() / 1000) + 600,
    }
    const data = Buffer.from(JSON.stringify(payload)).toString('base64url')
    const hmac = crypto.createHmac('sha256', secret).update(data).digest('base64url')
    return `${data}.${hmac}`
  }

  verifyState(state: string): { userId: string; appIndex: number } | null {
    const secret = this.getStateSecret()
    const dot = state.lastIndexOf('.')
    if (dot === -1) return null
    const data = state.slice(0, dot)
    const sig = state.slice(dot + 1)
    const expected = crypto.createHmac('sha256', secret).update(data).digest('base64url')
    const a = Buffer.from(sig)
    const b = Buffer.from(expected)
    // Constant-time compare (anti timing attack, ADR-0015)
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
    try {
      const payload = JSON.parse(Buffer.from(data, 'base64url').toString())
      if (Date.now() > payload.exp * 1000) return null
      return { userId: payload.userId, appIndex: typeof payload.appIndex === 'number' ? payload.appIndex : 0 }
    } catch {
      return null
    }
  }

  async register(email: string, password: string, name?: string) {
    const existing = await this.prisma.user.findUnique({ where: { email } })
    if (existing) {
      throw new ConflictException('Email already registered')
    }

    const passwordHash = await bcrypt.hash(password, this.SALT_ROUNDS)

    const user = await this.prisma.user.create({
      data: { email, passwordHash, name: name ?? null },
      select: { id: true, email: true, name: true },
    })

    return user
  }

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      select: { id: true, email: true, name: true, passwordHash: true },
    })

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid email or password')
    }

    const valid = await bcrypt.compare(password, user.passwordHash)
    if (!valid) {
      throw new UnauthorizedException('Invalid email or password')
    }

    return { id: user.id, email: user.email, name: user.name }
  }

  /**
   * Exchange OAuth code for tokens by calling Meta's token endpoint,
   * then look up or create the Threads account + user.
   */
  async handleOAuthCallback(code: string, userId: string, appIndex = 0) {
    // Quota fallback (ADR-0016): app penuh (25 tester) → skipNext() + retry SEKALI di app berikutnya.
    let attempt = 0
    let lastApp: { id: string; secret: string; index: number } | null = null
    while (attempt < 2) {
      try {
        const app =
          attempt === 0
            ? { ...(await this.appRegistry.getAppAt(appIndex)), index: appIndex }
            : await this.nextAppAfterSkip()
        lastApp = app
        this.logger.log(`OAuth callback: using app#${app.index + 1} (${app.id.slice(0, 6)}…)`)
        const tokenData = await this.exchangeCodeForToken(code, app.id, app.secret)
        this.logger.log(`Token exchange OK — user_id=${tokenData.user_id}`)
        const longLived = await this.exchangeForLongLivedToken(tokenData.access_token, app.secret)
        this.logger.log(`Long-lived token OK — expires_in=${longLived.expires_in}`)
        const profile = await this.fetchThreadsProfile(longLived.access_token, tokenData.user_id)
        this.logger.log(`Profile fetch OK — id=${profile.id} username=${profile.username}`)
        return this.upsertAccountFromTokens(userId, {
          accessToken: longLived.access_token,
          threadsUserId: String(profile.id),
          expiresIn: longLived.expires_in,
          username: profile.username,
          name: profile.name,
          image: profile.threads_profile_picture_url,
          appId: app.id,
        })
      } catch (err: unknown) {
        if (attempt === 0 && isQuotaExhausted(err)) {
          this.logger.warn(`app#${(lastApp?.index ?? appIndex) + 1} quota exhausted — skipNext + retry`)
          attempt += 1
          continue
        }
        if (axios.isAxiosError(err)) {
          this.logger.error(
            `Meta API error: status=${err.response?.status} body=${JSON.stringify(err.response?.data)}`,
          )
        } else {
          this.logger.error(`handleOAuthCallback error: ${(err as Error).message}`)
        }
        throw err
      }
    }
    throw new Error('handleOAuthCallback: quota retry exhausted')
  }

  /** App berikutnya setelah skipNext (quota fallback) — index NYATA dari registry. */
  private async nextAppAfterSkip(): Promise<{ id: string; secret: string; index: number }> {
    await this.appRegistry.skipNext()
    const stats = await this.appRegistry.peekStats()
    const id = await this.appRegistry.getClientId()
    const secret = await this.appRegistry.getClientSecret()
    return { id, secret, index: stats.currentIndex }
  }

  /**
   * Encrypt and upsert a Threads account from known tokens/profile.
   * Reused by POST /auth/threads/link and handleOAuthCallback.
   */
  async upsertAccountFromTokens(
    userId: string,
    params: {
      accessToken: string
      threadsUserId: string
      expiresIn?: number
      username?: string | null
      name?: string | null
      image?: string | null
      /** App Meta yang dipakai connect (ADR-0016) — null utk jalur non-OAuth (mis. link manual). */
      appId?: string | null
    },
  ) {
    const existingAccount = await this.prisma.account.findUnique({
      where: {
        provider_providerAccountId: {
          provider: 'threads',
          providerAccountId: params.threadsUserId,
        },
      },
    })

    if (existingAccount && existingAccount.userId !== userId) {
      throw new ConflictException(
        'This Threads account is already connected to another user',
      )
    }

    if (!existingAccount) {
      if (params.username) {
        const dupByUsername = await this.prisma.account.findFirst({
          where: { userId, provider: 'threads', threadsUsername: params.username },
        })
        if (dupByUsername) {
          const encryptedAccessToken = this.encryption.encrypt(params.accessToken)
          const expiresAt =
            typeof params.expiresIn === 'number'
              ? Math.floor(Date.now() / 1000) + params.expiresIn
              : undefined
          const updated = await this.prisma.account.update({
            where: { id: dupByUsername.id },
            data: {
              providerAccountId: params.threadsUserId,
              accessToken: encryptedAccessToken,
              ...(expiresAt !== undefined && { expiresAt }),
              ...(params.name !== undefined && { threadsName: params.name }),
              ...(params.image !== undefined && { threadsImage: params.image }),
              scope: this.config.get<string>('THREADS_SCOPES'),
              threadsTokenStatus: 'VALID',
              // Reconnect = timpa (upsert) — jangan buat row baru (best practice AGENTS.md)
              ...(params.appId !== undefined && { connectedAppId: params.appId }),
            },
          })
      await this.analyticsQueue.add('recent-posts', {
        type: 'recent-posts',
        accountId: dupByUsername.id,
      }, {
        jobId: `recent-posts-${dupByUsername.id}`,
        removeOnComplete: true,
        removeOnFail: true,
        priority: 2,
      })
      this.logger.log(`Enqueued recent-posts sync for account ${dupByUsername.id}`)

      return {
        id: dupByUsername.id,
        threadsUserId: dupByUsername.providerAccountId,
        threadsUsername: dupByUsername.threadsUsername,
        threadsName: dupByUsername.threadsName,
      }
        }
      }
      const maxAccounts = parseInt(
        this.config.get<string>('MAX_THREADS_ACCOUNTS') || '20',
        10,
      )
      const count = await this.prisma.account.count({
        where: { userId, provider: 'threads' },
      })
      if (count >= maxAccounts) {
        throw new BadRequestException(
          `Maximum of ${maxAccounts} Threads accounts reached`,
        )
      }
    }

    const encryptedAccessToken = this.encryption.encrypt(params.accessToken)
    const expiresAt =
      typeof params.expiresIn === 'number'
        ? Math.floor(Date.now() / 1000) + params.expiresIn
        : undefined

    // Ownership (ADR-0016): urutan akun ke-N utk app tsb (round-robin distribution).
    // Hanya saat CREATE (row belum ada) — reconnect (update) mempertahankan order asli.
    let connectionOrder = 0
    if (params.appId && !existingAccount) {
      connectionOrder =
        (await this.prisma.account.count({
          where: { userId, provider: 'threads', connectedAppId: params.appId },
        })) + 1
    }

    const account = await this.prisma.account.upsert({
      where: {
        provider_providerAccountId: {
          provider: 'threads',
          providerAccountId: params.threadsUserId,
        },
      },
      create: {
        userId,
        type: 'oauth',
        provider: 'threads',
        providerAccountId: params.threadsUserId,
        accessToken: encryptedAccessToken,
        expiresAt,
        threadsUsername: params.username ?? undefined,
        threadsName: params.name ?? undefined,
        threadsImage: params.image ?? undefined,
        scope: this.config.get<string>('THREADS_SCOPES'),
        connectedAppId: params.appId ?? null,
        connectionOrder,
      },
      update: {
        accessToken: encryptedAccessToken,
        ...(expiresAt !== undefined && { expiresAt }),
        ...(params.username !== undefined && {
          threadsUsername: params.username,
        }),
        ...(params.name !== undefined && { threadsName: params.name }),
        ...(params.image !== undefined && { threadsImage: params.image }),
        scope: this.config.get<string>('THREADS_SCOPES'),
        threadsTokenStatus: 'VALID',
        ...(params.appId !== undefined && { connectedAppId: params.appId }),
      },
    })

    if (!existingAccount) {
      await this.analyticsQueue.add('daily', {
        type: 'daily',
        accountId: account.id,
      }, {
        jobId: `analytics-daily-${account.id}`,
        priority: 1,
      })
      this.logger.log(`Enqueued 90-day backfill analytics for new account ${account.id}`)
    }

    await this.analyticsQueue.add('recent-posts', {
      type: 'recent-posts',
      accountId: account.id,
    }, {
      jobId: `recent-posts-${account.id}`,
      removeOnComplete: true,
      removeOnFail: true,
      priority: 2,
    })
    this.logger.log(`Enqueued recent-posts sync for account ${account.id}`)

    return {
      id: account.id,
      threadsUserId: account.providerAccountId,
      threadsUsername: account.threadsUsername,
      threadsName: account.threadsName,
    }
  }

  /**
   * Fetch Threads profile using a known access token and user id.
   * Used by POST /auth/threads/link when profile fields are not provided.
   */
  async fetchProfile(accessToken: string, userId: string) {
    return this.fetchThreadsProfile(accessToken, userId)
  }

  async disconnect(accountId: string, userId: string) {
    const account = await this.prisma.account.findFirst({
      where: { id: accountId, userId },
    })

    if (!account) {
      throw new NotFoundException('Account not found')
    }

    await this.prisma.account.delete({ where: { id: accountId } })
    return { success: true }
  }

  async getSession(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        image: true,
        accounts: {
          select: {
            id: true,
            provider: true,
            providerAccountId: true,
            threadsUsername: true,
            threadsName: true,
            threadsImage: true,
          },
        },
      },
    })

    return user
  }

  async refreshAccessToken(accountId: string): Promise<string> {
    const account = await this.prisma.account.findUnique({
      where: { id: accountId },
    })

    if (!account) {
      throw new NotFoundException(`Account ${accountId} not found`)
    }

    const currentToken = this.encryption.decrypt(account.accessToken)

    const response = await axios.get(
      'https://graph.threads.net/refresh_access_token',
      {
        params: {
          grant_type: 'th_refresh_token',
          access_token: currentToken,
        },
      },
    )

    const { access_token, expires_in } = response.data

    const encryptedAccessToken = this.encryption.encrypt(access_token)
    const expiresAt =
      typeof expires_in === 'number'
        ? Math.floor(Date.now() / 1000) + expires_in
        : undefined

    await this.prisma.account.update({
      where: { id: accountId },
      data: {
        accessToken: encryptedAccessToken,
        ...(expiresAt !== undefined && { expiresAt }),
        threadsTokenStatus: 'VALID',
      },
    })

    this.logger.log(`Refreshed access token for account ${accountId}`)

    return access_token
  }

  private async exchangeCodeForToken(code: string, clientId: string, clientSecret: string): Promise<{
    access_token: string
    user_id: string
    expires_in: number
    refresh_token?: string
  }> {
    const redirectUri = `${this.config.get<string>('NEXTAUTH_URL')}/api/auth/threads/callback`

    const params = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
      code,
    })

    const response = await axios.post(
      'https://graph.threads.net/oauth/access_token',
      params.toString(),
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        transformResponse: [],
      },
    )

    const rawStr = response.data as string
    const userIdRaw = rawStr.match(/"user_id"\s*:\s*(\d+)/)?.[1] ?? '0'
    const parsed = JSON.parse(rawStr)

    return {
      access_token: parsed.access_token,
      user_id: userIdRaw,
      expires_in: parsed.expires_in,
      refresh_token: parsed.refresh_token,
    }
  }

  async exchangeForLongLivedToken(shortLivedToken: string, clientSecret: string): Promise<{
    access_token: string
    expires_in: number
  }> {
    const response = await axios.get(
      'https://graph.threads.net/access_token',
      {
        params: {
          grant_type: 'th_exchange_token',
          client_secret: clientSecret,
          access_token: shortLivedToken,
        },
      },
    )
    return {
      access_token: response.data.access_token,
      expires_in: response.data.expires_in,
    }
  }

  private async fetchThreadsProfile(
    accessToken: string,
    userId: string,
  ): Promise<{
    id: string
    username: string
    name: string
    threads_profile_picture_url?: string
  }> {
    const response = await axios.get(
      'https://graph.threads.net/v1.0/me',
      {
        params: {
          fields: 'id,username,name,threads_profile_picture_url',
          access_token: accessToken,
        },
      },
    )

    return response.data
  }
}
