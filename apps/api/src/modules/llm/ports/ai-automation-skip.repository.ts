import type { AiAutomationSkip } from '@prisma/client'

/** Port skip slot (user cancel slot sengaja — jangan diisi ulang). */
export abstract class AiAutomationSkipRepository {
  abstract listByAutomation(automationId: string): Promise<AiAutomationSkip[]>
  abstract deleteOlderThan(automationId: string, before: Date): Promise<number>
  abstract create(data: { automationId: string; accountId: string; slotTime: Date }): Promise<AiAutomationSkip | null>
}
