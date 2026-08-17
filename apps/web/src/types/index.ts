// ────────────────────────────
// Account Types
// ────────────────────────────
export interface ThreadsAccount {
  id: string
  threadsUserId: string
  threadsUsername: string
  threadsName: string
  threadsProfilePic: string | null
  isActive: boolean
  lastSyncedAt: string | null
  followerCount?: number
}

// ────────────────────────────
// Post Types
// ────────────────────────────
export type PostStatus = "DRAFT" | "SCHEDULED" | "PUBLISHING" | "PUBLISHED" | "FAILED"

export interface PostMedia {
  id: string
  url: string
  thumbnailUrl?: string | null
  mimeType?: string | null
}

export interface Post {
  id: string
  accountId: string
  text: string
  mediaUrls: string[]
  status: PostStatus
  permalink: string | null
  threadsPostId: string | null
  errorMessage: string | null
  scheduledAt: string | null
  publishedAt: string | null
  createdAt: string
  updatedAt: string
  automationId?: string | null
  pollOptions?: string[] | null
  media?: PostMedia[]
  account?: {
    id: string
    threadsUsername: string
    threadsName: string
  }
}

export interface ScheduledPost {
  id: string
  postId: string
  scheduledAt: string
  status: string
  post: Post
}

export interface PostWithMetrics extends Post {
  metrics?: PostMetrics
}

export interface PostMetrics {
  views: number
  likes: number
  replies: number
  reposts: number
  quotes: number
  clicks: number
}

// ────────────────────────────
// Analytics Types
// ────────────────────────────
export interface DashboardOverview {
  followers: number
  followersDelta: number
  impressions: number
  engagementRate: number
  likes: number
  replies: number
  reposts: number
  quotes: number
  postsCount: number
  period: "7d" | "30d" | "90d"
  syncStatus: "pending" | "ready" | "empty"
}

export interface EngagementTrend {
  date: string
  value: number
}

export interface AccountOverview {
  overview: DashboardOverview
  engagementTrend: EngagementTrend[]
  recentPosts: PostWithMetrics[]
  upcomingScheduled: Post[]
}

// ────────────────────────────
// Media Types
// ────────────────────────────
export interface MediaAsset {
  id: string
  filename: string
  originalName: string
  mimeType: string
  size: number
  width: number | null
  height: number | null
  url: string
  thumbnailUrl: string | null
  alt: string | null
  title: string | null
  description: string | null
  personaId: string | null
  createdAt: string
}

// ────────────────────────────
// LLM Types
// ────────────────────────────
export type ToneOption = "casual" | "professional" | "witty" | "inspirational" | "educational"
export type LengthOption = "short" | "medium" | "long"

export interface LLMGenerateRequest {
  topic: string
  tone: ToneOption
  length: LengthOption
  accountId?: string
  context?: string
}

export interface LLMDraft {
  id: string
  text: string
  tone: string | null
  topic: string | null
  createdAt: string
}

export interface LLMGenerateResponse {
  drafts: LLMDraft[]
  usage?: {
    model: string
    tokensIn: number
    tokensOut: number
    durationMs: number
  }
}

// ────────────────────────────
// AI Persona Types
// ────────────────────────────
export type PersonaType = "founder" | "company" | "influencer" | "reviewer" | "other"

export interface Persona {
  id: string
  userId: string
  accountId: string | null
  personaType: PersonaType
  displayName: string
  niche: string | null
  voiceStyle: string | null
  bio: string | null
  language: string
  targetAudience: {
    geo?: string
    interests?: string[]
    timezone?: string
    [key: string]: unknown
  } | null
  learningNotes: string | null
  trendNote: { name?: string; mechanics?: string[]; examples?: string[] } | null
  trendNoteExpiresAt: string | null
  trendActive: boolean
  trendExpiresInDays: number
  goals: string[]
  links: CtaLink[]
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface CtaLink {
  title: string
  /** Wajib kecuali type="bio" (CTA bio = tanpa link, diarahkan ke bio profile) */
  url?: string
  /** affiliate · sponsor · own · bio — HANYA metadata; Threads tidak punya hashtag, tipe tidak menghasilkan tagar/topic apa pun */
  type?: "affiliate" | "sponsor" | "own" | "bio"
}

export interface TrendingItem {
  title: string
  url: string
  source: string
  publishedAt: string | null
}

export interface TrendingStatus {
  personaId: string
  items: TrendingItem[]
  fetchedAt: string | null
  fresh: boolean
  refreshing: boolean
  providerConfigured: boolean
  provider: "tavily" | "serper" | "none"
  ttlHours: number
}

export interface PersonaDraft {
  id: string
  text: string
  tone: string | null
  topic: string | null
  createdAt: string
}

export interface AutomationConfig {
  id: string | null
  accountId: string
  enabled: boolean
  postsPerDay: number
  ctaRate: number
  bioRate: number
  withImages: boolean
  preferredTimes: string[]
  timezone: string
  personaId: string | null
  persona: {
    id: string
    displayName: string
    personaType: string
  } | null
  nextRunAt: string | null
  lastRunAt: string | null
  defaults: {
    slots: string[]
    note: string
    disclaimer: string
  }
}

// ────────────────────────────
// Settings Types
// ────────────────────────────
export type ThemeMode = "light" | "dark" | "system"

export interface UserPreferences {
  defaultTone: ToneOption | null
  defaultPostLength: LengthOption | null
  timezone: string
  theme: ThemeMode
}

// ────────────────────────────
// Shared API Types
// ────────────────────────────
export interface ApiResponse<T> {
  success: boolean
  data: T
  meta?: PaginationMeta
}

export interface PaginationMeta {
  page: number
  limit: number
  total: number
  totalPages: number
}
