import {
  BadRequestException,
  NotFoundException,
  ConflictException,
} from '@nestjs/common'
import { PostsService, CreatePostDto } from './posts.service'

describe('PostsService', () => {
  const userId = 'user-1'
  const accountId = 'acc-1'
  const now = new Date('2026-08-01T00:00:00.000Z')

  const mockAccount = { id: accountId, userId }
  const mockDraftPost = {
    id: 'post-1',
    text: 'Hello Threads',
    accountId,
    userId,
    status: 'DRAFT',
    mediaUrls: [],
    threadsPostId: null,
    permalink: null,
    publishedAt: null,
  }
  const mockScheduledPost = {
    id: 'post-sched',
    text: 'Scheduled post',
    accountId,
    userId,
    status: 'SCHEDULED',
    mediaUrls: [],
    threadsPostId: null,
    permalink: null,
    publishedAt: null,
  }
  const mockPublishedPost = {
    id: 'post-pub',
    text: 'Published post',
    accountId,
    userId,
    status: 'PUBLISHED',
    mediaUrls: [],
    threadsPostId: 'threads-1',
    permalink: 'https://threads.net/p/1',
    publishedAt: new Date(),
  }

  function createService(prismaOverrides: Record<string, unknown> = {}) {
    const created = { ...mockDraftPost }
    const prisma = {
      account: {
        findFirst: jest.fn().mockResolvedValue(mockAccount),
      },
      media: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      post: {
        create: jest.fn().mockResolvedValue(created),
        findFirst: jest.fn().mockResolvedValue(created),
        findMany: jest.fn().mockResolvedValue([created]),
        count: jest.fn().mockResolvedValue(1),
        update: jest.fn().mockResolvedValue(created),
        delete: jest.fn().mockResolvedValue({}),
      },
      postMedia: {
        createMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      scheduledPost: {
        create: jest.fn().mockResolvedValue({ id: 'sched-1' }),
        upsert: jest.fn().mockResolvedValue({ id: 'sched-1' }),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        delete: jest.fn().mockResolvedValue({}),
      },
      ...prismaOverrides,
    }
    const publishQueue = { add: jest.fn().mockResolvedValue({ id: 'job-1' }), remove: jest.fn() } as any
    const enqueuePublish = jest.fn().mockResolvedValue('job-1')
    const enqueuePublishNow = jest.fn().mockResolvedValue('job-now-1')
    return {
      service: new PostsService(prisma as any, { enqueuePublish, enqueuePublishNow } as never, publishQueue),
      prisma,
      publishQueue,
      enqueuePublish,
      enqueuePublishNow,
    }
  }

  beforeEach(() => {
    jest.useFakeTimers()
    jest.setSystemTime(now)
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  describe('create', () => {
    it('rejects text longer than 500 characters', async () => {
      const { service, prisma } = createService()
      await expect(
        service.create(userId, {
          accountId,
          text: 'x'.repeat(501),
        }),
      ).rejects.toBeInstanceOf(BadRequestException)
      expect(prisma.post.create).not.toHaveBeenCalled()
    })

    it('creates draft when text is within 500 characters', async () => {
      const { service, prisma } = createService()
      const text = 'Hello Threads'
      const post = await service.create(userId, { accountId, text })
      expect(post.text).toBe(text)
      expect(prisma.post.create).toHaveBeenCalled()
    })

    it('rejects when account does not belong to user', async () => {
      const { service } = createService({
        account: { findFirst: jest.fn().mockResolvedValue(null) },
      })
      await expect(
        service.create(userId, { accountId, text: 'ok' }),
      ).rejects.toBeInstanceOf(NotFoundException)
    })

    it('creates DRAFT with scheduledAt but does NOT enqueue (no double-enqueue)', async () => {
      const { service, prisma, enqueuePublish } = createService()
      const futureDate = new Date(now.getTime() + 86400000).toISOString()

      prisma.post.create.mockResolvedValue({
        ...mockDraftPost,
        id: 'post-sched-1',
        status: 'DRAFT',
      })
      prisma.post.findFirst.mockResolvedValue({
        ...mockDraftPost,
        id: 'post-sched-1',
        status: 'DRAFT',
        scheduledPost: { id: 'sched-1', scheduledAt: futureDate },
      })

      const result = await service.create(userId, {
        accountId,
        text: 'Scheduled draft',
        scheduledAt: futureDate,
      })

      expect(prisma.post.create).toHaveBeenCalled()
      expect(result.status).toBe('DRAFT')
      expect(enqueuePublish).not.toHaveBeenCalled()
    })

    it('creates SCHEDULED post with scheduledAt and enqueues once', async () => {
      const { service, prisma, enqueuePublish } = createService()
      const futureDate = new Date(now.getTime() + 86400000).toISOString()

      prisma.post.create.mockResolvedValue({
        ...mockDraftPost,
        id: 'post-sched-2',
        status: 'SCHEDULED',
      })
      prisma.post.findFirst.mockResolvedValue({
        ...mockDraftPost,
        id: 'post-sched-2',
        status: 'SCHEDULED',
        scheduledPost: { id: 'sched-1', scheduledAt: futureDate },
      })

      const result = await service.create(userId, {
        accountId,
        text: 'Scheduled post',
        status: 'SCHEDULED' as any,
        scheduledAt: futureDate,
      })

      expect(prisma.post.create).toHaveBeenCalled()
      expect(result.status).toBe('SCHEDULED')
      expect(enqueuePublish).toHaveBeenCalledTimes(1)
    })

    it('creates with mediaIds and creates PostMedia relations', async () => {
      const { service, prisma } = createService()
      prisma.media.findMany.mockResolvedValue([
        { id: 'media-1', url: 'https://cdn.example.com/img.jpg', userId },
      ])
      prisma.post.create.mockResolvedValue({
        ...mockDraftPost,
        id: 'post-media-1',
        mediaUrls: ['https://cdn.example.com/img.jpg'],
      })
      prisma.post.findFirst.mockResolvedValue({
        ...mockDraftPost,
        id: 'post-media-1',
        text: 'Post with media',
        mediaUrls: ['https://cdn.example.com/img.jpg'],
      })

      const result = await service.create(userId, {
        accountId,
        text: 'Post with media',
        mediaIds: ['media-1'],
      })

      expect(prisma.postMedia.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.arrayContaining([
            expect.objectContaining({ mediaId: 'media-1' }),
          ]),
        }),
      )
      expect(result.text).toBe('Post with media')
    })
  })

  describe('findAll', () => {
    it('returns paginated posts with meta', async () => {
      const { service, prisma } = createService()
      prisma.post.findMany.mockResolvedValue([mockDraftPost])

      const result = await service.findAll(userId, { page: 1, limit: 10 })

      expect(result.data).toHaveLength(1)
      expect(result.meta).toEqual({
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
      })
      expect(prisma.post.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId },
          skip: 0,
          take: 10,
        }),
      )
    })

    it('filters by status and accountId', async () => {
      const { service, prisma } = createService()
      await service.findAll(userId, { status: 'DRAFT' as any, accountId })

      expect(prisma.post.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: 'DRAFT',
            accountId,
          }),
        }),
      )
    })

    it('applies sorting', async () => {
      const { service, prisma } = createService()
      await service.findAll(userId, {
        sortBy: 'createdAt',
        sortOrder: 'asc',
      })

      expect(prisma.post.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { createdAt: 'asc' },
        }),
      )
    })

    it('uses defaults for empty params', async () => {
      const { service, prisma } = createService()
      await service.findAll(userId)

      expect(prisma.post.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
          take: 20,
          orderBy: { createdAt: 'desc' },
        }),
      )
    })
  })

  describe('findOne', () => {
    it('returns post when found', async () => {
      const { service } = createService()
      const result = await service.findOne('post-1', userId)
      expect(result.id).toBe('post-1')
    })

    it('throws NotFoundException when not found', async () => {
      const { service, prisma } = createService()
      prisma.post.findFirst.mockResolvedValue(null)

      await expect(
        service.findOne('missing', userId),
      ).rejects.toBeInstanceOf(NotFoundException)
    })
  })

  describe('update', () => {
    it('rejects text longer than 500 characters', async () => {
      const { service } = createService()
      await expect(
        service.update('post-1', userId, { text: 'x'.repeat(501) }),
      ).rejects.toBeInstanceOf(BadRequestException)
    })

    it('rejects update when post is PUBLISHED', async () => {
      const { service, prisma } = createService()
      prisma.post.findFirst.mockResolvedValue({
        ...mockPublishedPost,
        scheduledPost: null,
      })

      await expect(
        service.update('post-pub', userId, { text: 'new text' }),
      ).rejects.toBeInstanceOf(BadRequestException)
    })

    it('rejects update when post is PUBLISHING', async () => {
      const { service, prisma } = createService()
      prisma.post.findFirst.mockResolvedValue({
        ...mockDraftPost,
        status: 'PUBLISHING',
        scheduledPost: null,
      })

      await expect(
        service.update('post-1', userId, { text: 'new text' }),
      ).rejects.toBeInstanceOf(BadRequestException)
    })

    it('throws NotFoundException when post not found', async () => {
      const { service, prisma } = createService()
      prisma.post.findFirst.mockResolvedValue(null)

      await expect(
        service.update('missing', userId, { text: 'ok' }),
      ).rejects.toBeInstanceOf(NotFoundException)
    })

    it('deletes scheduledPost when status changed to DRAFT', async () => {
      const { service, prisma } = createService()
      prisma.post.findFirst.mockResolvedValue({
        ...mockScheduledPost,
        scheduledPost: { id: 'sched-1', jobId: 'job-1' },
      })

      await service.update('post-sched', userId, { status: 'DRAFT' as any })

      expect(prisma.scheduledPost.delete).toHaveBeenCalledWith({
        where: { postId: 'post-sched' },
      })
    })

    it('updates media when mediaIds provided', async () => {
      const { service, prisma } = createService()
      prisma.post.findFirst.mockResolvedValue({
        ...mockDraftPost,
        scheduledPost: null,
      })
      prisma.media.findMany.mockResolvedValue([
        { id: 'media-1', url: 'https://example.com/img.jpg', userId },
      ])
      prisma.post.update.mockResolvedValue({ ...mockDraftPost, mediaUrls: ['https://example.com/img.jpg'] })

      await service.update('post-1', userId, { mediaIds: ['media-1'] })

      expect(prisma.postMedia.deleteMany).toHaveBeenCalledWith({
        where: { postId: 'post-1' },
      })
      expect(prisma.postMedia.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.arrayContaining([
            expect.objectContaining({ mediaId: 'media-1' }),
          ]),
        }),
      )
    })
  })

  describe('remove', () => {
    it('deletes a draft post', async () => {
      const { service, prisma } = createService()
      prisma.post.findFirst.mockResolvedValue({
        ...mockDraftPost,
        scheduledPost: null,
      })

      const result = await service.remove('post-1', userId)
      expect(result).toEqual({ success: true })
      expect(prisma.post.delete).toHaveBeenCalledWith({ where: { id: 'post-1' } })
    })

    it('throws when deleting a published post', async () => {
      const { service, prisma } = createService()
      prisma.post.findFirst.mockResolvedValue({
        ...mockPublishedPost,
        scheduledPost: null,
      })

      await expect(
        service.remove('post-pub', userId),
      ).rejects.toBeInstanceOf(BadRequestException)
    })

    it('throws NotFoundException when post not found', async () => {
      const { service, prisma } = createService()
      prisma.post.findFirst.mockResolvedValue(null)

      await expect(
        service.remove('missing', userId),
      ).rejects.toBeInstanceOf(NotFoundException)
    })
  })

  describe('schedule', () => {
    it('schedules a post and enqueues once', async () => {
      const { service, prisma, enqueuePublish } = createService()
      const futureDate = new Date(now.getTime() + 86400000).toISOString()
      prisma.post.findFirst.mockResolvedValue({
        ...mockDraftPost,
        scheduledPost: null,
      })
      prisma.scheduledPost.upsert.mockResolvedValue({ id: 'sched-new', jobId: null })

      const result = await service.schedule('post-1', userId, futureDate)

      expect(result.success).toBe(true)
      expect(result.scheduledAt).toBe(futureDate)
      expect(enqueuePublish).toHaveBeenCalledTimes(1)
      expect(enqueuePublish).toHaveBeenCalledWith(
        expect.objectContaining({
          postId: 'post-1',
          accountId,
          scheduledAt: expect.any(Date),
        }),
      )
      expect(prisma.post.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: 'SCHEDULED' },
        }),
      )
    })

    it('throws ConflictException when post is already published', async () => {
      const { service, prisma } = createService()
      prisma.post.findFirst.mockResolvedValue({
        ...mockPublishedPost,
        scheduledPost: null,
      })

      await expect(
        service.schedule('post-pub', userId, new Date(now.getTime() + 86400000).toISOString()),
      ).rejects.toBeInstanceOf(ConflictException)
    })

    it('throws BadRequestException when scheduled time is in the past', async () => {
      const { service, prisma } = createService()
      prisma.post.findFirst.mockResolvedValue({
        ...mockDraftPost,
        scheduledPost: null,
      })

      const pastDate = new Date(now.getTime() - 86400000).toISOString()

      await expect(
        service.schedule('post-1', userId, pastDate),
      ).rejects.toBeInstanceOf(BadRequestException)
    })

    it('throws NotFoundException when post not found', async () => {
      const { service, prisma } = createService()
      prisma.post.findFirst.mockResolvedValue(null)

      await expect(
        service.schedule('missing', userId, new Date(now.getTime() + 86400000).toISOString()),
      ).rejects.toBeInstanceOf(NotFoundException)
    })

    it('removes existing job and re-schedules', async () => {
      const { service, prisma, enqueuePublish, publishQueue } = createService()
      const futureDate = new Date(now.getTime() + 86400000).toISOString()
      prisma.post.findFirst.mockResolvedValue({
        ...mockDraftPost,
        scheduledPost: { id: 'sched-old', jobId: 'publish-post-1' },
      })

      await service.schedule('post-1', userId, futureDate)

      expect(publishQueue.remove).toHaveBeenCalledWith('publish-post-1')
      expect(enqueuePublish).toHaveBeenCalledTimes(1)
    })
  })

  describe('publish', () => {
    it('publishes a draft post and enqueues once', async () => {
      const { service, prisma, enqueuePublishNow } = createService()
      prisma.post.findFirst.mockResolvedValue({
        ...mockDraftPost,
        scheduledPost: null,
      })

      const result = await service.publish('post-1', userId)

      expect(result.success).toBe(true)
      expect(result.message).toBe('Publishing started')
      expect(prisma.post.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: 'PUBLISHING' },
        }),
      )
      expect(enqueuePublishNow).toHaveBeenCalledWith('post-1', accountId, userId)
    })

    it('throws ConflictException when already published', async () => {
      const { service, prisma } = createService()
      prisma.post.findFirst.mockResolvedValue({
        ...mockPublishedPost,
        scheduledPost: null,
      })

      await expect(
        service.publish('post-pub', userId),
      ).rejects.toBeInstanceOf(ConflictException)
    })

    it('throws NotFoundException when post not found', async () => {
      const { service, prisma } = createService()
      prisma.post.findFirst.mockResolvedValue(null)

      await expect(
        service.publish('missing', userId),
      ).rejects.toBeInstanceOf(NotFoundException)
    })

    it('removes existing scheduled job before enqueuing', async () => {
      const { service, prisma, publishQueue, enqueuePublishNow } = createService()
      prisma.post.findFirst.mockResolvedValue({
        ...mockDraftPost,
        scheduledPost: { id: 'sched-1', jobId: 'publish-post-1' },
      })

      await service.publish('post-1', userId)

      expect(publishQueue.remove).toHaveBeenCalledWith('publish-post-1')
      expect(enqueuePublishNow).toHaveBeenCalledTimes(1)
    })
  })
})
