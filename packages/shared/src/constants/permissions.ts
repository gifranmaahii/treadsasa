export const THREADS_PERMISSIONS = {
  SCOPES: [
    'threads_basic',
    'threads_content_publish',
    'threads_read_replies',
    'threads_manage_replies',
    'threads_manage_insights',
    'threads_delete',
    'threads_location_tagging',
  ] as const,

  SCOPE_DESCRIPTIONS: {
    threads_basic: 'Read basic profile info',
    threads_content_publish: 'Create and publish posts',
    threads_read_replies: 'Read replies to your posts',
    threads_manage_replies: 'Reply to comments',
    threads_manage_insights: 'Access post and account analytics',
    threads_delete: 'Delete your posts',
    threads_location_tagging: 'Tag locations on posts',
  } as Record<string, string>,
} as const

export type ThreadsScope = (typeof THREADS_PERMISSIONS.SCOPES)[number]
