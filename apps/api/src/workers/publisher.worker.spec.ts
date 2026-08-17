import { PublisherWorker } from './publisher.worker'
import { CtaReplyUseCase } from '../modules/llm/usecases'

describe('PublisherWorker', () => {
  const mockAccount = {
    id: 'acc-1',
    providerAccountId: 'threads-user-1',
    accessToken: 'encrypted-token',
    threadsTokenStatus: 'VALID',
  }

  const mockTextPost = {
    id: 'post-1',
    accountId: 'acc-1',
    userId: 'user-1',
    text: 'Hello Threads!',
    mediaUrls: [],
    status: 'DRAFT',
    threadsPostId: null,
    permalink: null,
    errorMessage: null,
  }

  const mockMediaPost = {
    id: 'post-2',
    accountId: 'acc-1',
    userId: 'user-1',
    text: 'Check this out!',
    mediaUrls: ['https://cdn.example.com/image.jpg'],
    status: 'DRAFT',
    threadsPostId: null,
    permalink: null,
    errorMessage: null,
  }

  const mockPublishedResult = {
    id: 'threads-123',
    permalink: 'https://threads.net/@user/post/123',
  }

  const mockMediaContainer = { id: 'container-1' }

  let worker: PublisherWorker
  let prisma: any
  let threadsService: any
  let threadsClient: any
  let encryption: any
  let authService: any
  let analyticsQueue: any
  let publishQueue: any
  let llmClient: any
  let publishLimitPort: any

  function createWorker() {
    return new PublisherWorker(
      prisma,
      threadsClient,
      encryption,
      authService,
      publishLimitPort,
      new CtaReplyUseCase({
        generate: jest.fn().mockResolvedValue({ content: 'CTA reply test', model: 'm', tokensIn: 1, tokensOut: 1, durationMs: 1 }),
      } as never),
      publishQueue,
      analyticsQueue,
    )
  }

  function makeAxiosError(status: number, body: any): any {
    const err: any = new Error(body?.error?.message || 'API error')
    err.response = {
      status,
      data: body,
    }
    return err
  }

  beforeEach(() => {
    jest.useFakeTimers()
    jest.setSystemTime(new Date('2026-08-01T00:00:00.000Z'))
    publishLimitPort = { getRemaining: jest.fn().mockResolvedValue({ remaining: 100 }) }

    prisma = {
      aiPersona: { findFirst: jest.fn() },
      lLMGenerationLog: { create: jest.fn().mockResolvedValue({}) },
      post: {
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        findMany: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      account: {
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
      scheduledPost: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    }

    threadsService = {}
    threadsClient = {
      createContainer: jest.fn(),
      getPost: jest.fn(),
      publishContainer: jest.fn(),
      getContainerStatus: jest.fn(),
    }

    encryption = {
      decrypt: jest.fn().mockReturnValue('decrypted-token'),
    }

    analyticsQueue = {
      add: jest.fn().mockResolvedValue(undefined),
    }

    publishQueue = {
      add: jest.fn().mockResolvedValue(undefined),
      remove: jest.fn().mockResolvedValue(undefined),
    }

    llmClient = {
      generate: jest.fn().mockResolvedValue({ content: 'Test reply', model: 'test', tokensIn: 1, tokensOut: 1, durationMs: 1 }),
    }

    authService = {
      refreshAccessToken: jest.fn().mockRejectedValue(new Error('No refresh token')),
    }

    worker = createWorker()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  describe('process', () => {
    it('publishes a text-only post successfully (two-step: createContainer + publishContainer)', async () => {
      prisma.post.findUnique.mockResolvedValue(mockTextPost)
      prisma.account.findUnique.mockResolvedValue(mockAccount)
      threadsClient.createContainer.mockResolvedValue({ id: 'container-text-1' })
      threadsClient.publishContainer.mockResolvedValue(mockPublishedResult)

      const result = await worker.process({
        data: { postId: 'post-1', accountId: 'acc-1', userId: 'user-1' },
      } as any)

      expect(threadsClient.createContainer).toHaveBeenCalledWith(
        'threads-user-1', 'decrypted-token', { mediaType: 'TEXT', text: 'Hello Threads!' },
      )
      expect(threadsClient.publishContainer).toHaveBeenCalledWith(
        'threads-user-1', 'decrypted-token', 'container-text-1',
      )
      expect(prisma.post.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'post-1' },
          data: expect.objectContaining({
            status: 'PUBLISHED',
            threadsPostId: 'threads-123',
            permalink: 'https://threads.net/@user/post/123',
          }),
        }),
      )
      expect(prisma.scheduledPost.updateMany).toHaveBeenCalledWith({
        where: { postId: 'post-1' },
        data: { status: 'COMPLETED' },
      })
      expect(analyticsQueue.add).toHaveBeenCalled()
      expect(result).toEqual({
        success: true,
        threadsPostId: 'threads-123',
        permalink: 'https://threads.net/@user/post/123',
      })
    })

    it('publishes a media post successfully', async () => {
      prisma.post.findUnique.mockResolvedValue(mockMediaPost)
      prisma.account.findUnique.mockResolvedValue(mockAccount)
      threadsClient.createContainer.mockResolvedValue(mockMediaContainer)
      threadsClient.getContainerStatus
        .mockResolvedValue({ id: 'container-1', status: 'FINISHED' })
      threadsClient.publishContainer.mockResolvedValue(mockPublishedResult)

      const result = await worker.process({
        data: { postId: 'post-2', accountId: 'acc-1', userId: 'user-1' },
      } as any)

      expect(threadsClient.createContainer).toHaveBeenCalledWith(
        'threads-user-1', 'decrypted-token',
        { mediaType: 'IMAGE', mediaUrl: 'https://cdn.example.com/image.jpg', text: 'Check this out!' },
      )
      expect(threadsClient.getContainerStatus).toHaveBeenCalledWith('container-1', 'decrypted-token')
      expect(threadsClient.publishContainer).toHaveBeenCalledWith(
        'threads-user-1', 'decrypted-token', 'container-1',
      )
      expect(result.success).toBe(true)
      expect(result.threadsPostId).toBe('threads-123')
    })

    it('publishes a multi-media post as a CAROUSEL (children → parent)', async () => {
      const carouselPost = {
        ...mockMediaPost,
        mediaUrls: [
          'https://cdn.example.com/a.jpg',
          'https://cdn.example.com/b.jpg',
          'https://cdn.example.com/c.jpg',
        ],
      }
      prisma.post.findUnique.mockResolvedValue(carouselPost)
      prisma.account.findUnique.mockResolvedValue(mockAccount)
      threadsClient.createContainer
        .mockResolvedValueOnce({ id: 'child-1' })
        .mockResolvedValueOnce({ id: 'child-2' })
        .mockResolvedValueOnce({ id: 'child-3' })
        .mockResolvedValueOnce({ id: 'parent-carousel' })
      threadsClient.getContainerStatus.mockResolvedValue({ id: 'x', status: 'FINISHED' })
      threadsClient.publishContainer.mockResolvedValue(mockPublishedResult)

      const result = await worker.process({
        data: { postId: 'post-2', accountId: 'acc-1', userId: 'user-1' },
      } as any)

      // 3 child containers, then 1 parent CAROUSEL
      expect(threadsClient.createContainer).toHaveBeenCalledTimes(4)
      expect(threadsClient.createContainer.mock.calls[0][2]).toEqual({
        mediaType: 'IMAGE',
        mediaUrl: 'https://cdn.example.com/a.jpg',
      })
      expect(threadsClient.createContainer.mock.calls[2][2]).toEqual({
        mediaType: 'IMAGE',
        mediaUrl: 'https://cdn.example.com/c.jpg',
      })
      // Parent includes children ids + text
      expect(threadsClient.createContainer.mock.calls[3][2]).toEqual({
        mediaType: 'CAROUSEL',
        children: ['child-1', 'child-2', 'child-3'],
        text: 'Check this out!',
      })
      // All children waited for FINISHED
      expect(threadsClient.getContainerStatus).toHaveBeenCalledWith('child-1', 'decrypted-token')
      expect(threadsClient.getContainerStatus).toHaveBeenCalledWith('child-2', 'decrypted-token')
      expect(threadsClient.getContainerStatus).toHaveBeenCalledWith('child-3', 'decrypted-token')
      expect(threadsClient.publishContainer).toHaveBeenCalledWith(
        'threads-user-1', 'decrypted-token', 'parent-carousel',
      )
      expect(result.success).toBe(true)
      expect(result.threadsPostId).toBe('threads-123')
      expect(result.carouselChildIds).toEqual(['child-1', 'child-2', 'child-3'])
    })

    it('fails carousel publish when a child container errors', async () => {
      const carouselPost = {
        ...mockMediaPost,
        mediaUrls: [
          'https://cdn.example.com/a.jpg',
          'https://cdn.example.com/b.mp4',
        ],
      }
      prisma.post.findUnique.mockResolvedValue(carouselPost)
      prisma.account.findUnique.mockResolvedValue(mockAccount)
      threadsClient.createContainer
        .mockResolvedValueOnce({ id: 'child-1' })
        .mockResolvedValueOnce({ id: 'child-2' })
      threadsClient.getContainerStatus.mockResolvedValue({ id: 'child-2', status: 'ERROR' })

      await expect(
        worker.process({
          data: { postId: 'post-2', accountId: 'acc-1', userId: 'user-1' },
        } as any),
      ).rejects.toThrow('Media processing failed')

      // Parent CAROUSEL container must never be created or published
      expect(threadsClient.createContainer).toHaveBeenCalledTimes(2)
      expect(threadsClient.publishContainer).not.toHaveBeenCalled()
      // Post only got the initial PUBLISHING update — no success update
      expect(prisma.post.update).not.toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'PUBLISHED' }),
        }),
      )
    })

    it('skips already published post', async () => {
      prisma.post.findUnique.mockResolvedValue({ ...mockTextPost, status: 'PUBLISHED' })

      const result = await worker.process({
        data: { postId: 'post-1', accountId: 'acc-1', userId: 'user-1' },
      } as any)

      expect(threadsClient.createContainer).not.toHaveBeenCalled()
      expect(result).toEqual({ skipped: true, reason: 'already_published' })
    })

    it('throws when post is not found', async () => {
      prisma.post.findUnique.mockResolvedValue(null)

      await expect(
        worker.process({
          data: { postId: 'missing', accountId: 'acc-1', userId: 'user-1' },
        } as any),
      ).rejects.toThrow('Post missing not found')
    })

    it('throws when account is not found', async () => {
      prisma.post.findUnique.mockResolvedValue(mockTextPost)
      prisma.account.findUnique.mockResolvedValue(null)

      await expect(
        worker.process({
          data: { postId: 'post-1', accountId: 'missing', userId: 'user-1' },
        } as any),
      ).rejects.toThrow('Account missing not found')
    })

    it('handles token expiry OAuthException (code 190, subcode 463)', async () => {
      prisma.post.findUnique.mockResolvedValue(mockTextPost)
      prisma.account.findUnique.mockResolvedValue(mockAccount)

      const err = makeAxiosError(400, {
        error: {
          message: '(#190) Access token has expired',
          type: 'OAuthException',
          code: 190,
          error_subcode: 463,
          fbtrace_id: 'ABC123',
        },
      })
      threadsClient.createContainer.mockRejectedValue(err)

      const result = await worker.process({
        data: { postId: 'post-1', accountId: 'acc-1', userId: 'user-1' },
      } as any)

      expect(prisma.account.update).toHaveBeenCalledWith({
        where: { id: 'acc-1' },
        data: { threadsTokenStatus: 'EXPIRED' },
      })
      expect(prisma.post.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'FAILED',
            errorMessage: expect.stringContaining('Token has expired'),
          }),
        }),
      )
      expect(result).toBeUndefined()
    })

    it('handles token expiry OAuthException (code 190, subcode 467)', async () => {
      prisma.post.findUnique.mockResolvedValue(mockTextPost)
      prisma.account.findUnique.mockResolvedValue(mockAccount)

      const err = makeAxiosError(400, {
        error: {
          message: '(#190) Access token has been revoked',
          type: 'OAuthException',
          code: 190,
          error_subcode: 467,
          fbtrace_id: 'DEF456',
        },
      })
      threadsClient.createContainer.mockRejectedValue(err)

      const result = await worker.process({
        data: { postId: 'post-1', accountId: 'acc-1', userId: 'user-1' },
      } as any)

      expect(prisma.account.update).toHaveBeenCalledWith({
        where: { id: 'acc-1' },
        data: { threadsTokenStatus: 'EXPIRED' },
      })
      expect(prisma.post.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'FAILED',
            errorMessage: expect.stringContaining('Token has been revoked'),
          }),
        }),
      )
      expect(result).toBeUndefined()
    })

    it('handles HTTP 401 as token expiry', async () => {
      prisma.post.findUnique.mockResolvedValue(mockTextPost)
      prisma.account.findUnique.mockResolvedValue(mockAccount)

      const err = makeAxiosError(401, {
        error: {
          message: 'Invalid OAuth 2.0 Access Token',
          type: 'OAuthException',
          code: 190,
        },
      })
      threadsClient.createContainer.mockRejectedValue(err)

      const result = await worker.process({
        data: { postId: 'post-1', accountId: 'acc-1', userId: 'user-1' },
      } as any)

      expect(prisma.account.update).toHaveBeenCalledWith({
        where: { id: 'acc-1' },
        data: { threadsTokenStatus: 'EXPIRED' },
      })
      expect(result).toBeUndefined()
    })

    it('throws when media processing returns ERROR', async () => {
      prisma.post.findUnique.mockResolvedValue(mockMediaPost)
      prisma.account.findUnique.mockResolvedValue(mockAccount)
      threadsClient.createContainer.mockResolvedValue(mockMediaContainer)
      threadsClient.getContainerStatus.mockResolvedValue({ id: 'c-1', status: 'ERROR' })

      await expect(
        worker.process({
          data: { postId: 'post-2', accountId: 'acc-1', userId: 'user-1' },
        } as any),
      ).rejects.toThrow('Media processing failed')
    })

    it('throws for transient API errors (rate limit)', async () => {
      prisma.post.findUnique.mockResolvedValue(mockTextPost)
      prisma.account.findUnique.mockResolvedValue(mockAccount)

      const err = makeAxiosError(429, {
        error: {
          message: '(#4) Application request rate limit reached',
          type: 'OAuthException',
          code: 4,
        },
      })
      threadsClient.createContainer.mockRejectedValue(err)

      await expect(
        worker.process({
          data: { postId: 'post-1', accountId: 'acc-1', userId: 'user-1' },
        } as any),
      ).rejects.toThrow()
      expect(prisma.account.update).not.toHaveBeenCalled()
    })

    it('throws for transient API errors (server error 5xx)', async () => {
      prisma.post.findUnique.mockResolvedValue(mockTextPost)
      prisma.account.findUnique.mockResolvedValue(mockAccount)

      const err = makeAxiosError(500, {
        error: {
          message: 'Internal server error',
          type: 'FacebookApiException',
          code: 2,
        },
      })
      threadsClient.createContainer.mockRejectedValue(err)

      await expect(
        worker.process({
          data: { postId: 'post-1', accountId: 'acc-1', userId: 'user-1' },
        } as any),
      ).rejects.toThrow()
      expect(prisma.account.update).not.toHaveBeenCalled()
    })

    it('handles HTTP 403 as token expiry (forbidden)', async () => {
      prisma.post.findUnique.mockResolvedValue(mockTextPost)
      prisma.account.findUnique.mockResolvedValue(mockAccount)

      const err = makeAxiosError(403, {
        error: {
          message: '(#10) Application does not have permission for this action',
          type: 'OAuthException',
          code: 10,
        },
      })
      threadsClient.createContainer.mockRejectedValue(err)

      const result = await worker.process({
        data: { postId: 'post-1', accountId: 'acc-1', userId: 'user-1' },
      } as any)

      expect(prisma.account.update).toHaveBeenCalledWith({
        where: { id: 'acc-1' },
        data: { threadsTokenStatus: 'EXPIRED' },
      })
      expect(result).toBeUndefined()
    })

    it('handles non-axios error without response data', async () => {
      prisma.post.findUnique.mockResolvedValue(mockTextPost)
      prisma.account.findUnique.mockResolvedValue(mockAccount)

      const err = new Error('Network connection lost')
      threadsClient.createContainer.mockRejectedValue(err)

      await expect(
        worker.process({
          data: { postId: 'post-1', accountId: 'acc-1', userId: 'user-1' },
        } as any),
      ).rejects.toThrow('Network connection lost')
      expect(prisma.account.update).not.toHaveBeenCalled()
    })

    it('records structured error message with fbtrace_id', async () => {
      prisma.post.findUnique.mockResolvedValue(mockTextPost)
      prisma.account.findUnique.mockResolvedValue(mockAccount)

      const err = makeAxiosError(400, {
        error: {
          message: '(#100) Invalid parameter',
          type: 'GraphMethodException',
          code: 100,
          fbtrace_id: 'XYZ789',
        },
      })
      threadsClient.createContainer.mockRejectedValue(err)

      const result = await worker.process({
        data: { postId: 'post-1', accountId: 'acc-1', userId: 'user-1' },
      } as any)

      expect(result).toBeUndefined()
      expect(prisma.post.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'FAILED',
            errorMessage: expect.stringContaining('XYZ789'),
          }),
        }),
      )
    })
  })

  describe('process cta-reply enqueue (ADR-0012/0013 regression)', () => {
    it('enqueues CTA reply job when post has ctaLink', async () => {
      prisma.post.findUnique.mockResolvedValue({ ...mockMediaPost, text: 'post dengan cta', mediaUrls: [], ctaLink: { title: 'X', url: 'https://x', type: 'affiliate' } })
      prisma.account.findUnique.mockResolvedValue(mockAccount)
      threadsClient.createContainer.mockResolvedValue(mockMediaContainer)
      threadsClient.getContainerStatus.mockResolvedValue({ id: 'container-1', status: 'FINISHED' })
      threadsClient.publishContainer.mockResolvedValue(mockPublishedResult)

      await worker.process({ data: { postId: 'post-2', accountId: 'acc-1', userId: 'user-1' } } as any)

      expect(publishQueue.add).toHaveBeenCalledWith(
        'cta-reply',
        expect.objectContaining({ type: 'cta-reply', postId: 'post-2', accountId: 'acc-1' }),
        expect.objectContaining({ jobId: 'cta-reply-post-2' }),
      )
    })
  })

  describe('handleCtaReply token handling (ADR-0012 regression)', () => {
    it('passes ENCRYPTED token to publishLimitPort (not plaintext)', async () => {
      const ctaPost = {
        id: 'post-cta', accountId: 'acc-1', userId: 'user-1', text: 'x',
        mediaUrls: [], status: 'PUBLISHED', threadsPostId: 'tp-1',
        ctaLink: { title: 'X', url: 'https://x', type: 'affiliate' }, ctaStyle: 'reply', automationId: null,
      }
      prisma.post.findUnique.mockResolvedValue(ctaPost)
      prisma.account.findUnique.mockResolvedValue({ id: 'acc-1', userId: 'user-1', providerAccountId: 'p1', accessToken: 'enc:iv:tag', threadsTokenStatus: 'VALID' })
      prisma.aiPersona.findFirst.mockResolvedValue(null)
      prisma.lLMGenerationLog.create.mockResolvedValue({})
      threadsClient.createContainer.mockResolvedValue({ id: 'c1' })
      threadsClient.publishContainer.mockResolvedValue({ id: 'reply-1' })
      publishLimitPort.getRemaining.mockResolvedValue({ remaining: 10 })

      await (worker as any).handleCtaReply('post-cta', 'acc-1')

      expect(publishLimitPort.getRemaining).toHaveBeenCalledWith('p1', 'enc:iv:tag')
    })
  })

  describe('pollMediaStatus', () => {
    beforeEach(() => {
      jest.useRealTimers()
    })

    it('returns FINISHED when media is ready', async () => {
      threadsClient.getContainerStatus.mockResolvedValue({ id: 'c-1', status: 'FINISHED' })

      const result = await (worker as any).pollMediaStatus('c-1', 'token', 3, 100)

      expect(result).toBe('FINISHED')
      expect(threadsClient.getContainerStatus).toHaveBeenCalledTimes(1)
    })

    it('returns ERROR when media processing fails', async () => {
      threadsClient.getContainerStatus.mockResolvedValue({ id: 'c-1', status: 'ERROR' })

      const result = await (worker as any).pollMediaStatus('c-1', 'token', 3, 100)

      expect(result).toBe('ERROR')
    })

    it('returns TIMEOUT when max attempts exceeded', async () => {
      threadsClient.getContainerStatus.mockResolvedValue({ id: 'c-1', status: 'PROCESSING' })

      const result = await (worker as any).pollMediaStatus('c-1', 'token', 3, 10)

      expect(result).toBe('TIMEOUT')
      expect(threadsClient.getContainerStatus).toHaveBeenCalledTimes(3)
    }, 10000)

    it('retries on poll error', async () => {
      threadsClient.getContainerStatus
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce({ id: 'c-1', status: 'FINISHED' })

      const result = await (worker as any).pollMediaStatus('c-1', 'token', 3, 10)

      expect(result).toBe('FINISHED')
      expect(threadsClient.getContainerStatus).toHaveBeenCalledTimes(2)
    }, 10000)
  })

  describe('multi-thread sequential publish', () => {
    it('publishes segments sequentially with reply_to_id chain', async () => {
      const threadPosts = [
        {
          id: 'post-1',
          text: 'Part 1',
          mediaUrls: [],
          threadIndex: 0,
          threadId: 'thread-1',
          topicTag: null,
          locationId: null,
          locationName: null,
          pollOptions: null,
          textEntities: null,
        },
        {
          id: 'post-2',
          text: 'Part 2',
          mediaUrls: [],
          threadIndex: 1,
          threadId: 'thread-1',
          topicTag: null,
          locationId: null,
          locationName: null,
          pollOptions: null,
          textEntities: null,
        },
      ]

      prisma.post.findUnique.mockResolvedValue({
        ...mockTextPost,
        id: 'post-1',
        threadId: 'thread-1',
        threadIndex: 0,
      })
      prisma.post.findMany.mockResolvedValue(threadPosts)
      prisma.account.findUnique.mockResolvedValue(mockAccount)
      threadsClient.createContainer
        .mockResolvedValueOnce({ id: 'container-1' })
        .mockResolvedValueOnce({ id: 'container-2' })
      threadsClient.publishContainer
        .mockResolvedValueOnce({ id: 'threads-1' })
        .mockResolvedValueOnce({ id: 'threads-2' })
      threadsClient.getPost.mockResolvedValue({ permalink: 'https://threads.net/@user/thread/1' })

      const result = await worker.process({
        data: { postId: 'post-1', accountId: 'acc-1', userId: 'user-1' },
      } as any)

      expect(threadsClient.createContainer).toHaveBeenCalledTimes(2)
      // Second call should include reply_to_id
      expect(threadsClient.createContainer.mock.calls[1][2]).toHaveProperty('replyToId', 'threads-1')
      expect(result.threadPostIds).toEqual(['threads-1', 'threads-2'])
    })

    it('marks all FAILED on partial failure', async () => {
      const threadPosts = [
        {
          id: 'post-1',
          text: 'Part 1',
          mediaUrls: [],
          threadIndex: 0,
          threadId: 'thread-1',
          topicTag: null,
          locationId: null,
          locationName: null,
          pollOptions: null,
          textEntities: null,
        },
        {
          id: 'post-2',
          text: 'Part 2',
          mediaUrls: [],
          threadIndex: 1,
          threadId: 'thread-1',
          topicTag: null,
          locationId: null,
          locationName: null,
          pollOptions: null,
          textEntities: null,
        },
      ]

      prisma.post.findUnique.mockResolvedValue({
        ...mockTextPost,
        id: 'post-1',
        threadId: 'thread-1',
        threadIndex: 0,
      })
      prisma.post.findMany.mockResolvedValue(threadPosts)
      prisma.account.findUnique.mockResolvedValue(mockAccount)
      threadsClient.createContainer.mockResolvedValue({ id: 'container-1' })
      threadsClient.publishContainer.mockResolvedValueOnce({ id: 'threads-1' })
      threadsClient.createContainer.mockResolvedValueOnce({ id: 'container-2' })
      threadsClient.publishContainer.mockRejectedValueOnce(new Error('Publish failed'))

      await expect(worker.process({
        data: { postId: 'post-1', accountId: 'acc-1', userId: 'user-1' },
      } as any)).rejects.toThrow('Publish failed')

      expect(prisma.post.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'FAILED' }),
        }),
      )
    })
  })
})
