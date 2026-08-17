export type PostStatus = 'DRAFT' | 'SCHEDULED' | 'PUBLISHING' | 'PUBLISHED' | 'FAILED'
export type ScheduleStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED'
export type DraftSource = 'MANUAL' | 'LLM_GENERATED'

export interface TextEntity {
  offset: number
  length: number
  entityType: string
}

export interface GifAttachment {
  gif_id: string
  provider: string
  previewUrl?: string
  title?: string
}

export interface Post {
  id: string
  accountId: string
  text: string
  mediaUrls: string[]
  status: PostStatus
  threadsPostId?: string
  permalink?: string
  errorMessage?: string
  createdAt: string
  publishedAt?: string
  // ── Advanced composer fields ──
  topicTag?: string
  locationId?: string
  locationName?: string
  pollOptions?: string[]
  textEntities?: TextEntity[]
  gifAttachment?: GifAttachment
  threadId?: string
  threadIndex?: number
}

export interface ScheduledPost {
  id: string
  postId: string
  scheduledAt: string
  status: ScheduleStatus
  post: Post
}

export interface CreatePostInput {
  accountId: string
  text: string
  mediaIds?: string[]
  // ── Advanced composer fields ──
  topicTag?: string
  locationId?: string
  locationName?: string
  pollOptions?: string[]
  textEntities?: TextEntity[]
  gifAttachment?: GifAttachment
  threadId?: string
  threadIndex?: number
}

export interface SchedulePostInput {
  postId: string
  scheduledAt: string
}
