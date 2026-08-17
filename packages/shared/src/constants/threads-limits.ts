export const THREADS_LIMITS = {
  /** Maximum text length per post */
  MAX_TEXT_LENGTH: 500,

  /** Maximum file size for media uploads (bytes) */
  MAX_MEDIA_SIZE: 100 * 1024 * 1024, // 100MB

  /** Accepted image MIME types */
  ACCEPTED_IMAGE_TYPES: ['image/jpeg', 'image/png', 'image/gif'],

  /** Accepted video MIME types */
  ACCEPTED_VIDEO_TYPES: ['video/mp4'],

  /** Maximum media poll duration (minutes) */
  MEDIA_POLL_MAX_MINUTES: 5,

  /** Media poll interval (seconds) */
  MEDIA_POLL_INTERVAL_SEC: 60,

  /** Threads API rate limit base */
  API_RATE_LIMIT_BASE: 4800,

  /** LLM rate limit per user per hour */
  LLM_RATE_LIMIT_PER_HOUR: 20,

  /** OAuth state TTL (seconds) */
  OAUTH_STATE_TTL: 300, // 5 minutes

  /** Maximum segments in a multi-post thread chain */
  MAX_THREAD_SEGMENTS: 5,

  /** Maximum length of a topic tag (characters) */
  MAX_TOPIC_TAG_LENGTH: 50,

  /** Maximum number of poll options */
  MAX_POLL_OPTIONS: 4,

  /** Minimum number of poll options */
  MIN_POLL_OPTIONS: 2,
} as const
