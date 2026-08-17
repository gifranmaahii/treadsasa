/** Value object properti persona — tanpa dependensi framework. */
export interface PersonaProperties {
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
}

/** Representasi kanonik persona dalam bounded context LLM. */
export interface AiPersonaContext {
  id: string
  userId: string
  accountId: string | null
  displayName: string
  personaType: string
  properties: PersonaProperties
  learningNotes: string | null
  trendNote: Record<string, unknown> | null
  trendNoteExpiresAt: Date | null
  goals: string[]
  links: { title: string; url?: string; type?: string }[]
  isActive: boolean
}
