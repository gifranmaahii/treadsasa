import { BadRequestException } from '@nestjs/common'
import { THREADS_LIMITS } from '@threadsage/shared'

export interface PostDraftValidationInput {
  text?: string
  pollOptions?: string[] | null
  mediaIds?: string[] | null
  gifAttachment?: unknown
  topicTag?: string | null
}

/** Satu sumber aturan draft post (ADR-0011) — dipakai create & update; JANGAN hardcode batas. */
export function validatePostDraft(dto: PostDraftValidationInput): void {
  const text = dto.text ?? ''
  if (text.length > THREADS_LIMITS.MAX_TEXT_LENGTH) {
    throw new BadRequestException(
      `Text exceeds Threads ${THREADS_LIMITS.MAX_TEXT_LENGTH} character limit`,
    )
  }

  const hasMedia = !!dto.mediaIds && dto.mediaIds.length > 0
  const hasPoll = !!dto.pollOptions && dto.pollOptions.length > 0
  const hasGif = !!dto.gifAttachment

  if (hasPoll && hasMedia) {
    throw new BadRequestException(
      'Poll and media are mutually exclusive — cannot use both in one post',
    )
  }
  if (hasGif && hasMedia) {
    throw new BadRequestException(
      'GIF and media are mutually exclusive — cannot use both in one post',
    )
  }
  if (hasGif && hasPoll) {
    throw new BadRequestException(
      'GIF and poll are mutually exclusive — cannot use both in one post',
    )
  }

  if (hasPoll) {
    const count = (dto.pollOptions as string[]).length
    if (count < THREADS_LIMITS.MIN_POLL_OPTIONS || count > THREADS_LIMITS.MAX_POLL_OPTIONS) {
      throw new BadRequestException(
        `Poll must have between ${THREADS_LIMITS.MIN_POLL_OPTIONS} and ${THREADS_LIMITS.MAX_POLL_OPTIONS} options`,
      )
    }
  }

  if (dto.topicTag && dto.topicTag.length > THREADS_LIMITS.MAX_TOPIC_TAG_LENGTH) {
    throw new BadRequestException(
      `Topic tag exceeds maximum length of ${THREADS_LIMITS.MAX_TOPIC_TAG_LENGTH} characters`,
    )
  }
}
