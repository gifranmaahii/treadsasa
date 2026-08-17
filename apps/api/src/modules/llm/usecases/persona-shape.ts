import type { AiPersona } from '@prisma/client'

/** Computed trendActive/trendExpiresInDays (guard expired server-side) — dipakai use cases. */
export function withTrendStateShape<T extends { trendNote?: unknown; trendNoteExpiresAt?: Date | null }>(p: T) {
  const exp = p.trendNoteExpiresAt
  const active = !!p.trendNote && !!exp && exp.getTime() > Date.now()
  return {
    ...p,
    trendActive: active,
    trendExpiresInDays: active && exp ? Math.ceil((exp.getTime() - Date.now()) / 86_400_000) : 0,
  }
}

export type PersonaWithTrend = ReturnType<typeof withTrendStateShape<AiPersona>>
