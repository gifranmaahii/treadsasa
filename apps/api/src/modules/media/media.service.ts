import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common'
import { PrismaService } from '../../config/database/prisma.service'
import { StorageService, UploadResult } from '../../config/storage/storage.service'

export interface MediaFilter {
  page?: number
  limit?: number
  search?: string
  mimeType?: string
  personaId?: string
}

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name)

  private readonly MAX_FILE_SIZE = 100 * 1024 * 1024 // 100 MB
  private readonly ALLOWED_MIME_TYPES = [
    'image/jpeg',
    'image/png',
    'image/gif',
    'video/mp4',
  ]

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
  ) {}

  async upload(userId: string, file: Express.Multer.File) {
    // Validate file size
    if (file.size > this.MAX_FILE_SIZE) {
      throw new BadRequestException('File exceeds maximum size of 100MB')
    }

    // Validate MIME type
    if (!this.ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      throw new BadRequestException(
        `Invalid file type. Allowed: ${this.ALLOWED_MIME_TYPES.join(', ')}`,
      )
    }

    // Upload to S3-compatible storage
    let uploadResult: UploadResult
    try {
      uploadResult = await this.storage.upload(userId, file)
    } catch (err) {
      this.logger.error(`Upload failed: ${err.message}`, err.stack)
      throw new BadRequestException('File upload failed. Please try again.')
    }

    // Create media record
    const media = await this.prisma.media.create({
      data: {
        userId,
        filename: uploadResult.key.split('/').pop()!,
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        url: uploadResult.url,
        thumbnailUrl: uploadResult.thumbnailUrl,
      },
    })

    return {
      id: media.id,
      filename: media.filename,
      originalName: media.originalName,
      mimeType: media.mimeType,
      size: media.size,
      url: media.url,
      thumbnailUrl: media.thumbnailUrl,
      createdAt: media.createdAt,
    }
  }

  async findAll(userId: string, filter: MediaFilter = {}) {
    const page = filter.page || 1
    const limit = filter.limit || 20
    const skip = (page - 1) * limit

    const where: any = { userId }

    if (filter.search) {
      where.OR = [
        { originalName: { contains: filter.search, mode: 'insensitive' } },
        { filename: { contains: filter.search, mode: 'insensitive' } },
      ]
    }

    if (filter.mimeType) {
      where.mimeType = { startsWith: filter.mimeType }
    }

    if (filter.personaId) {
      where.personaId = filter.personaId
    }

    const [data, total] = await Promise.all([
      this.prisma.media.findMany({
        where,
        select: {
          id: true,
          filename: true,
          originalName: true,
          mimeType: true,
          size: true,
          url: true,
          thumbnailUrl: true,
          width: true,
          height: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.media.count({ where }),
    ])

    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    }
  }

  async findOne(id: string, userId: string) {
    const media = await this.prisma.media.findFirst({
      where: { id, userId },
      select: {
        id: true,
        filename: true,
        originalName: true,
        mimeType: true,
        size: true,
        url: true,
        thumbnailUrl: true,
        width: true,
        height: true,
        alt: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: { posts: true },
        },
      },
    })

    if (!media) {
      throw new NotFoundException('Media not found')
    }

    return media
  }

  async update(
    id: string,
    userId: string,
    dto: { title?: string; description?: string; personaId?: string | null },
  ) {
    const media = await this.prisma.media.findFirst({ where: { id, userId } })
    if (!media) {
      throw new NotFoundException('Media not found')
    }
    if (dto.personaId) {
      const persona = await this.prisma.aiPersona.findFirst({
        where: { id: dto.personaId, userId },
        select: { id: true },
      })
      if (!persona) {
        throw new NotFoundException('Persona not found or does not belong to user')
      }
    }
    return this.prisma.media.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.personaId !== undefined && { personaId: dto.personaId }),
      },
      select: {
        id: true,
        filename: true,
        originalName: true,
        mimeType: true,
        size: true,
        url: true,
        thumbnailUrl: true,
        title: true,
        description: true,
        personaId: true,
        createdAt: true,
      },
    })
  }

  /** Hapus media dari storage + DB — SATU jalur (ADR-0013), dipakai remove & bulkDelete. */
  private async deleteMedia(media: { id: string; url: string; thumbnailUrl?: string | null }): Promise<void> {
    try {
      const key = media.url.split('/').slice(-3).join('/')
      await this.storage.delete(key)
      if (media.thumbnailUrl) {
        const thumbKey = media.thumbnailUrl.split('/').slice(-3).join('/')
        await this.storage.delete(thumbKey)
      }
    } catch (err) {
      this.logger.warn(`Storage deletion failed for ${media.id}: ${(err as Error).message}`)
    }
    await this.prisma.media.delete({ where: { id: media.id } })
  }

  async remove(id: string, userId: string) {
    const media = await this.prisma.media.findFirst({
      where: { id, userId },
    })

    if (!media) {
      throw new NotFoundException('Media not found')
    }

    await this.deleteMedia(media)

    return { success: true }
  }

  async bulkDelete(ids: string[], userId: string) {
    const mediaItems = await this.prisma.media.findMany({
      where: { id: { in: ids }, userId },
    })

    await Promise.all(mediaItems.map((media) => this.deleteMedia(media)))

    return { success: true, deleted: mediaItems.length }
  }
}
