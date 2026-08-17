/** Value object konfigurasi AI automation (jadwal + rates) — tanpa dependensi framework. */
export interface AutomationConfig {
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

/** Slot jadwal valid utk satu hari (HH:mm dalam timezone automation). */
export function slotTimesOf(config: Pick<AutomationConfig, 'preferredTimes' | 'postsPerDay'>): string[] {
  return (config.preferredTimes.length > 0
    ? config.preferredTimes
    : ['09:00', '19:00']
  ).slice(0, config.postsPerDay)
}
