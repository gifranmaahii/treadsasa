import { ConflictException, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import * as bcrypt from 'bcrypt'
import axios from 'axios'
import { AuthService } from './auth.service'
import { EncryptionService } from './encryption.service'

jest.mock('bcrypt')
jest.mock('axios')

const mockedAxios = axios as jest.Mocked<typeof axios>

  describe('AuthService (email/password)', () => {
    let service: AuthService
    let prisma: any
    let encryption: EncryptionService
    const mockAnalyticsQueue = { add: jest.fn() } as any
    const mockAppRegistry = {
      getAppAt: jest.fn().mockResolvedValue({ id: 'app-1', secret: 'secret-1' }),
      getClientSecret: jest.fn().mockResolvedValue('secret-1'),
      nextApp: jest.fn().mockResolvedValue({ id: 'app-1', secret: 'secret-1', index: 0 }),
      getClientId: jest.fn().mockResolvedValue('app-1'),
    } as any

    beforeEach(() => {
      prisma = {
        user: {
          findUnique: jest.fn(),
          create: jest.fn(),
        },
      }
      const config = {
        get: jest.fn((key: string) => {
          if (key === 'ENCRYPTION_KEY') return 'test-encryption-key-32chars!!'
          if (key === 'THREADS_SCOPES') return 'threads_basic'
          return undefined
        }),
      } as unknown as ConfigService
      encryption = new EncryptionService(config)
      service = new AuthService(prisma, config, encryption, mockAnalyticsQueue, mockAppRegistry)
      jest.clearAllMocks()
    })

  describe('register', () => {
    it('creates user with hashed password', async () => {
      prisma.user.findUnique.mockResolvedValue(null)
      ;(bcrypt.hash as jest.Mock).mockResolvedValue('hashed-pw-xyz')
      prisma.user.create.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        name: 'Test',
      })

      const result = await service.register('test@example.com', 'password123', 'Test')

      expect(result).toEqual({
        id: 'user-1',
        email: 'test@example.com',
        name: 'Test',
      })
      expect(bcrypt.hash).toHaveBeenCalledWith('password123', 12)
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: { email: 'test@example.com', passwordHash: 'hashed-pw-xyz', name: 'Test' },
        select: { id: true, email: true, name: true },
      })
    })

    it('throws ConflictException when email exists', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'existing' })

      await expect(
        service.register('dup@example.com', 'password123'),
      ).rejects.toBeInstanceOf(ConflictException)
    })

    it('allows registration without name', async () => {
      prisma.user.findUnique.mockResolvedValue(null)
      ;(bcrypt.hash as jest.Mock).mockResolvedValue('hash')
      prisma.user.create.mockResolvedValue({
        id: 'user-2',
        email: 'noname@example.com',
        name: null,
      })

      const result = await service.register('noname@example.com', 'secret1234')

      expect(result.name).toBeNull()
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: { email: 'noname@example.com', passwordHash: 'hash', name: null },
        select: { id: true, email: true, name: true },
      })
    })
  })

  describe('login', () => {
    it('returns user data for valid credentials', async () => {
      ;(bcrypt.compare as jest.Mock).mockResolvedValue(true)
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        name: 'Test',
        passwordHash: 'hashed-pw',
      })

      const result = await service.login('test@example.com', 'password123')

      expect(result).toEqual({
        id: 'user-1',
        email: 'test@example.com',
        name: 'Test',
      })
      expect(bcrypt.compare).toHaveBeenCalledWith('password123', 'hashed-pw')
    })

    it('throws UnauthorizedException when user not found', async () => {
      prisma.user.findUnique.mockResolvedValue(null)

      await expect(
        service.login('unknown@example.com', 'password123'),
      ).rejects.toBeInstanceOf(UnauthorizedException)
    })

    it('throws UnauthorizedException when user has no passwordHash', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-legacy',
        email: 'legacy@example.com',
        name: null,
        passwordHash: null,
      })

      await expect(
        service.login('legacy@example.com', 'anything'),
      ).rejects.toBeInstanceOf(UnauthorizedException)
    })

    it('throws UnauthorizedException when password wrong', async () => {
      ;(bcrypt.compare as jest.Mock).mockResolvedValue(false)
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        name: 'Test',
        passwordHash: 'hashed-pw',
      })

      await expect(
        service.login('test@example.com', 'wrong-password'),
      ).rejects.toBeInstanceOf(UnauthorizedException)
    })

    it('normalizes email case before lookup', async () => {
      prisma.user.findUnique.mockResolvedValue(null)

      await expect(
        service.login('Test@Example.COM', 'password123'),
      ).rejects.toBeInstanceOf(UnauthorizedException)

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'test@example.com' },
        select: { id: true, email: true, name: true, passwordHash: true },
      })
    })
  })
})

  describe('AuthService (big-int / dedupe / scope)', () => {
    let service: AuthService
    let prisma: any
    let encryption: EncryptionService
    const mockAnalyticsQueue = { add: jest.fn() } as any
    const mockAppRegistry = {
      getAppAt: jest.fn().mockResolvedValue({ id: 'app-1', secret: 'secret-1' }),
      getClientId: jest.fn().mockResolvedValue('app-1'),
      getClientSecret: jest.fn().mockResolvedValue('secret-1'),
      skipNext: jest.fn().mockResolvedValue(undefined),
      peekStats: jest.fn().mockResolvedValue({ totalApps: 1, currentIndex: 0, redisBacked: false, mode: 'single' }),
    } as any

    beforeEach(() => {
      prisma = {
        user: { findUnique: jest.fn(), create: jest.fn() },
        account: {
          findUnique: jest.fn(),
          findFirst: jest.fn(),
          count: jest.fn(),
          upsert: jest.fn(),
          update: jest.fn(),
        },
      }
      const config = {
        get: jest.fn((key: string) => {
          if (key === 'ENCRYPTION_KEY') return 'test-encryption-key-32chars!!'
          if (key === 'THREADS_SCOPES') return 'threads_basic,threads_location_tagging'
          if (key === 'THREADS_CLIENT_ID') return 'test-client-id'
          if (key === 'THREADS_CLIENT_SECRET') return 'test-client-secret'
          if (key === 'NEXTAUTH_URL') return 'http://localhost:3000'
          if (key === 'MAX_THREADS_ACCOUNTS') return '20'
          return undefined
        }),
      } as unknown as ConfigService
      encryption = new EncryptionService(config)
      service = new AuthService(prisma, config, encryption, mockAnalyticsQueue, mockAppRegistry)
      jest.clearAllMocks()
    })

  it('Item 3: preserves large user_id (> MAX_SAFE_INTEGER) as string', async () => {
    const largeUserId = '27722102050785172'
    const rawJson = `{"access_token":"st","user_id":${largeUserId},"expires_in":3600}`

    mockedAxios.post.mockResolvedValueOnce({ data: rawJson })
    mockedAxios.get
      .mockResolvedValueOnce({ data: { access_token: 'lt', expires_in: 5184000 } })
      .mockResolvedValueOnce({ data: { id: largeUserId, username: 'testuser', name: 'Test User' } })

    prisma.account.findUnique.mockResolvedValue(null)
    prisma.account.count.mockResolvedValue(0)
    prisma.account.upsert.mockResolvedValue({
      id: 'acc-1',
      providerAccountId: largeUserId,
      threadsUsername: 'testuser',
      threadsName: 'Test User',
    })

    const result = await service.handleOAuthCallback('some-code', 'user-1')

    expect(mockAppRegistry.getAppAt).toHaveBeenCalledWith(0)
    expect(prisma.account.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ connectedAppId: 'app-1' }),
      }),
    )
    expect(result.threadsUserId).toBe(largeUserId)
    expect(mockAnalyticsQueue.add).toHaveBeenCalledTimes(2)
    expect(mockAnalyticsQueue.add).toHaveBeenCalledWith('daily', expect.objectContaining({
      type: 'daily',
      accountId: 'acc-1',
    }), expect.objectContaining({
      jobId: 'analytics-daily-acc-1',
    }))
    expect(mockAnalyticsQueue.add).toHaveBeenCalledWith('recent-posts', expect.objectContaining({
      type: 'recent-posts',
      accountId: 'acc-1',
    }), expect.objectContaining({
      jobId: 'recent-posts-acc-1',
    }))
    expect(prisma.account.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          provider_providerAccountId: expect.objectContaining({
            providerAccountId: largeUserId,
          }),
        }),
        create: expect.objectContaining({
          providerAccountId: largeUserId,
        }),
      }),
    )
  })

  it('Item 5: dedupe by username — reconnect username sama → tetap 1 row', async () => {
    prisma.account.findUnique.mockResolvedValue(null)
    prisma.account.findFirst.mockResolvedValue({
      id: 'existing-dup',
      userId: 'user-1',
      provider: 'threads',
      providerAccountId: '27722102050785172',
      threadsUsername: 'testuser',
      threadsName: 'Old Name',
    })
    prisma.account.update.mockResolvedValue({
      id: 'existing-dup',
      providerAccountId: '27722102050785173',
      threadsUsername: 'testuser',
      threadsName: 'Updated Name',
    })

    const result = await service.upsertAccountFromTokens('user-1', {
      accessToken: 'new-token',
      threadsUserId: '27722102050785173',
      username: 'testuser',
      name: 'Updated Name',
    })

    expect(result.id).toBe('existing-dup')
    expect(prisma.account.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'existing-dup' },
        data: expect.objectContaining({
          providerAccountId: '27722102050785173',
          scope: 'threads_basic,threads_location_tagging',
          threadsTokenStatus: 'VALID',
        }),
      }),
    )
    expect(prisma.account.count).not.toHaveBeenCalled()
    expect(prisma.account.upsert).not.toHaveBeenCalled()
    expect(mockAnalyticsQueue.add).toHaveBeenCalledTimes(1)
    expect(mockAnalyticsQueue.add).toHaveBeenCalledWith('recent-posts', {
      type: 'recent-posts',
      accountId: 'existing-dup',
    }, expect.objectContaining({
      jobId: 'recent-posts-existing-dup',
    }))
  })

  it('Item 7: reconnect memperbarui scope di blok update', async () => {
    prisma.account.findUnique.mockResolvedValue({
      id: 'acc-1',
      userId: 'user-1',
      provider: 'threads',
      providerAccountId: '27722102050785172',
      threadsUsername: 'testuser',
    })

    prisma.account.upsert.mockResolvedValue({
      id: 'acc-1',
      providerAccountId: '27722102050785172',
      threadsUsername: 'testuser',
      threadsName: 'Test User',
    })

    const result = await service.upsertAccountFromTokens('user-1', {
      accessToken: 'updated-token',
      threadsUserId: '27722102050785172',
      username: 'testuser',
      name: 'Test User',
    })

    expect(prisma.account.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          scope: 'threads_basic,threads_location_tagging',
          threadsTokenStatus: 'VALID',
        }),
      }),
    )
    expect(result.threadsUserId).toBe('27722102050785172')
    expect(mockAnalyticsQueue.add).toHaveBeenCalledTimes(1)
    expect(mockAnalyticsQueue.add).toHaveBeenCalledWith('recent-posts', expect.objectContaining({
      type: 'recent-posts',
      accountId: 'acc-1',
    }), expect.objectContaining({
      jobId: 'recent-posts-acc-1',
    }))
  })
  it('quota fallback: skipNext + retry sekali di app berikutnya (ADR-0016)', async () => {
    const quotaErr = {
      response: { data: { error: { message: 'You have reached the maximum number of users for this app', type: 'OAuthException', code: 100 } } },
    }
    mockedAxios.post.mockRejectedValueOnce(quotaErr)
    mockedAxios.post.mockResolvedValueOnce({ data: '{"access_token":"st","user_id":123,"expires_in":3600}' })
    mockedAxios.get
      .mockResolvedValueOnce({ data: { access_token: 'lt', expires_in: 5184000 } })
      .mockResolvedValueOnce({ data: { id: 123, username: 'u', name: 'U' } })

    prisma.account.findUnique.mockResolvedValue(null)
    prisma.account.count.mockResolvedValue(0)
    prisma.account.upsert.mockResolvedValue({ id: 'acc-1', providerAccountId: '123', threadsUsername: 'u' })

    await service.handleOAuthCallback('some-code', 'user-1', 0)

    expect(mockAppRegistry.skipNext).toHaveBeenCalled()
    // retry memakai app aktif berikutnya (getClientSecret)
    expect(mockAppRegistry.getClientSecret).toHaveBeenCalled()
    expect(prisma.account.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ connectedAppId: 'app-1' }) }),
    )

    // Bersihkan sekali-values axios supaya test berikutnya tidak terkontaminasi
    ;(mockedAxios.post as jest.Mock).mockReset()
    ;(mockedAxios.get as jest.Mock).mockReset()
  })

})

describe('AuthService security (ADR-0015)', () => {
  it('signState/verifyState round-trips userId', () => {
    const svc = new AuthService(
      {} as any,
      { get: jest.fn((k: string) => (k === 'AUTH_SECRET' ? 'test-secret' : undefined)) } as any,
      {} as any,
      {} as any,
      {} as any,
    )
    const state = svc.signState('u1')
    expect(svc.verifyState(state)).toEqual({ userId: 'u1', appIndex: 0 })
  })

  it('verifyState rejects tampered signature', () => {
    const svc = new AuthService(
      {} as any,
      { get: jest.fn((k: string) => (k === 'AUTH_SECRET' ? 'test-secret' : undefined)) } as any,
      {} as any,
      {} as any,
      {} as any,
    )
    const state = svc.signState('u1')
    const tampered = state.slice(0, -1) + (state.endsWith('a') ? 'b' : 'a')
    expect(svc.verifyState(tampered)).toBeNull()
  })

  it('throws when secret is missing (no empty fallback)', () => {
    const svc = new AuthService(
      {} as any,
      { get: jest.fn(() => undefined) } as any,
      {} as any,
      {} as any,
      {} as any,
    )
    expect(() => svc.signState('u1')).toThrow(/required/)
  })
})
