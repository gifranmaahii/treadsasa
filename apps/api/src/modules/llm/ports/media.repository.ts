import type { Media } from '@prisma/client'

/** Port media — gambar folder persona (use-once lock) + relasi PostMedia. */
export abstract class MediaRepository {
  abstract pickUnusedPersonaImage(personaId: string): Promise<{
    id: string
    title: string
    description: string
    url: string
  } | null>
  abstract attachToPost(postId: string, mediaId: string): Promise<void>
  abstract countByPersona(personaId: string): Promise<number>
  abstract countLockedByPersona(personaId: string): Promise<number>
}
