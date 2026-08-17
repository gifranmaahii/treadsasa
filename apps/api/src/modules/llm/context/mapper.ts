import type { AiAutomation, AiPersona } from '@prisma/client'
import type { AiPersonaContext, PersonaProperties } from './persona-context'
import type { AutomationConfig } from './automation-config'

/** Mapper Prisma row → domain context (bounded context LLM). */
export function toPersonaContext(row: AiPersona): AiPersonaContext {
  const targetAudience =
    typeof row.targetAudience === 'object' && row.targetAudience !== null
      ? (row.targetAudience as PersonaProperties['targetAudience'])
      : null
  const properties: PersonaProperties = {
    niche: row.niche,
    voiceStyle: row.voiceStyle,
    bio: row.bio,
    language: row.language,
    targetAudience,
  }
  return {
    id: row.id,
    userId: row.userId,
    accountId: row.accountId,
    displayName: row.displayName,
    personaType: row.personaType,
    properties,
    learningNotes: row.learningNotes,
    trendNote: (row.trendNote ?? null) as Record<string, unknown> | null,
    trendNoteExpiresAt: row.trendNoteExpiresAt,
    goals: row.goals,
    links: Array.isArray(row.links)
      ? (row.links as { title: string; url?: string; type?: string }[])
      : [],
    isActive: row.isActive,
  }
}

/** Mapper Prisma row → konfigurasi automation. */
export function toAutomationConfig(row: AiAutomation): AutomationConfig {
  return {
    accountId: row.accountId,
    personaId: row.personaId,
    enabled: row.enabled,
    postsPerDay: row.postsPerDay,
    ctaRate: row.ctaRate,
    bioRate: row.bioRate,
    withImages: row.withImages,
    preferredTimes: row.preferredTimes,
    timezone: row.timezone,
    nextRunAt: row.nextRunAt,
  }
}
