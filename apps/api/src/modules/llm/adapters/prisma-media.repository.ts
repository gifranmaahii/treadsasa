import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../config/database/prisma.service'
import { MediaRepository } from '../ports'

/** Implementasi MediaRepository — gambar folder persona dgn use-once lock (parity worker). */
@Injectable()
export class PrismaMediaRepository extends MediaRepository {
  constructor(private readonly prisma: PrismaService) {
    super()
  }

  async pickUnusedPersonaImage(personaId: string): Promise<{
    id: string
    title: string
    description: string
    url: string
  } | null> {
    if (!personaId) return null
    const locked = await this.prisma.postMedia.findMany({
      where: {
        media: { personaId },
        post: { status: { in: ['SCHEDULED', 'PUBLISHING', 'PUBLISHED'] } },
      },
      select: { mediaId: true },
    })
    const lockedIds = locked.map((l) => l.mediaId)
    const images = await this.prisma.media.findMany({
      where: {
        personaId,
        mimeType: { startsWith: 'image/' },
        ...(lockedIds.length ? { id: { notIn: lockedIds } } : {}),
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, title: true, description: true, originalName: true, url: true },
    })
    if (images.length === 0) return null
    const img = images[0]
    return {
      id: img.id,
      title: img.title?.trim() || img.originalName,
      description: img.description?.trim() || '',
      url: img.url,
    }
  }

  countByPersona(personaId: string): Promise<number> {
    return this.prisma.media.count({ where: { personaId, mimeType: { startsWith: 'image/' } } })
  }

  countLockedByPersona(personaId: string): Promise<number> {
    return this.prisma.postMedia.count({
      where: {
        media: { personaId, mimeType: { startsWith: 'image/' } },
        post: { status: { in: ['SCHEDULED', 'PUBLISHING', 'PUBLISHED'] } },
      },
    })
  }

  async attachToPost(postId: string, mediaId: string): Promise<void> {
    await this.prisma.postMedia
      .createMany({ data: [{ postId, mediaId, order: 0 }] })
      .catch(() => undefined)
  }
}
