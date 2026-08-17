import type { AiAutomation } from '@prisma/client'

export interface AutomationUpsertInput {
  userId: string
  accountId: string
  personaId: string
  enabled: boolean
  postsPerDay: number
  ctaRate: number
  bioRate: number
  withImages: boolean
  preferredTimes: string[]
  timezone: string
  nextRunAt: Date | null
}

/**
 * Port repository automation — konfigurasi AI automation per akun.
 * Implementasi: adapters/PrismaAutomationRepository (row-lock $transaction di ticket 04).
 */
export interface AutomationWithContext {
  automation: AiAutomation
  persona: {
    id: string
    displayName: string
    personaType: string
    niche: string | null
    voiceStyle: string | null
    bio: string | null
    language: string
    targetAudience: unknown
    learningNotes: string | null
    goals: string[]
    links: unknown
    trendingCache?: unknown
    trendingFetchedAt?: Date | null
    trendNote?: unknown
    trendNoteExpiresAt?: Date | null
  } | null
  account: {
    userId: string
    providerAccountId: string
    accessToken: string
    threadsTokenStatus: string
  } | null
}

export abstract class AiAutomationRepository {
  abstract findForAccount(accountId: string): Promise<AiAutomation | null>
  abstract upsert(input: AutomationUpsertInput): Promise<AiAutomation>
  abstract upsertWithLock(
    input: AutomationUpsertInput,
  ): Promise<{ existing: AiAutomation | null; saved: AiAutomation }>
  abstract findIdsForAccount(accountId: string): Promise<string[]>
  abstract findByIdWithContext(id: string): Promise<AutomationWithContext | null>
  abstract findEnabled(): Promise<AiAutomation[]>
  abstract findByPersona(personaId: string): Promise<AiAutomation | null>
  abstract updateLastRunAt(id: string): Promise<void>
}
