import { Injectable, Logger, NotFoundException } from '@nestjs/common'
import {
  CancelAutomationUseCase,
  RefillScheduleUseCase,
  RunSlotUseCase,
  UpsertAutomationUseCase,
  type RunSlotInput,
  type RunSlotResult,
} from '../usecases'
import {
  AccountRepository,
  AiAutomationRepository,
  AiPersonaRepository,
  QueuePort,
} from '../ports'

/**
 * AutomationOrchestrator — koordinasi use case automation (tanpa business logic).
 * Menggantikan jalur AutomationService (upsert/cancel/refill/run-slot).
 */
@Injectable()
export class AutomationOrchestrator {
  private readonly logger = new Logger(AutomationOrchestrator.name)

  constructor(
    private readonly upsertUc: UpsertAutomationUseCase,
    private readonly cancelUc: CancelAutomationUseCase,
    private readonly refillUc: RefillScheduleUseCase,
    private readonly runSlotUc: RunSlotUseCase,
    private readonly accountRepo: AccountRepository,
    private readonly automationRepo: AiAutomationRepository,
    private readonly personaRepo: AiPersonaRepository,
    private readonly queue: QueuePort,
  ) {}

  /** Bootstrap worker: enqueue refill+learning utk semua automation enabled; trending utk persona aktif. */
  async bootstrap(): Promise<{ automations: number; trending: number }> {
    let automationsCount = 0
    let trendingCount = 0
    try {
      const automations = await this.automationRepo.findEnabled()
      for (const automation of automations) {
        try {
          await this.queue.enqueueRefill({ id: automation.id, accountId: automation.accountId, timezone: automation.timezone })
          await this.queue.enqueueLearning({ accountId: automation.accountId, timezone: automation.timezone })
          automationsCount++
        } catch (err) {
          this.logger.warn(`[AiAutomationWorker] enqueue refill/learning gagal: ${(err as Error).message}`)
        }
      }
    } catch (err) {
      this.logger.error(`[AiAutomationWorker] Failed to enqueue refill: ${(err as Error).message}`)
    }
    this.logger.log(
      `[AiAutomationWorker] Enqueued ai-automation refill + learning for ${automationsCount} enabled automation(s)`,
    )

    try {
      const personas = await this.personaRepo.findActiveAll()
      for (const persona of personas) {
        try {
          if (await this.queue.enqueueTrending(persona.id)) trendingCount++
        } catch {
          // persona gagal → lanjut (failure isolation)
        }
      }
    } catch (err) {
      this.logger.error(`[AiAutomationWorker] Failed to enqueue trending refresh: ${(err as Error).message}`)
    }
    this.logger.log(
      `[AiAutomationWorker] Enqueued trending refresh for ${trendingCount} active persona(s)`,
    )
    return { automations: automationsCount, trending: trendingCount }
  }

  upsertAutomation(
    userId: string,
    input: Omit<Parameters<UpsertAutomationUseCase['execute']>[0], 'userId'>,
  ) {
    return this.upsertUc.execute({ ...input, userId })
  }

  cancelAutomation(userId: string, accountId: string) {
    return this.cancelUc.execute(userId, accountId)
  }

  refillSchedule(userId: string | undefined, automationId: string) {
    return this.refillUc.execute({ userId, automationId })
  }

  runSlot(userId: string | undefined, input: RunSlotInput): Promise<RunSlotResult> {
    return this.runSlotUc.execute({ ...input, userId })
  }

  /** GET config (parity v1 AutomationService.get) — ownership + defaults. */
  async getAutomation(userId: string, accountId: string) {
    if (!(await this.accountRepo.findOwned(userId, accountId))) {
      throw new NotFoundException('Account not found')
    }
    const automation = await this.automationRepo.findForAccount(accountId)
    if (!automation) {
      return {
        id: null,
        accountId,
        enabled: false,
        postsPerDay: 1,
        ctaRate: 20,
        bioRate: 20,
        withImages: false,
        preferredTimes: [],
        timezone: 'Asia/Jakarta',
        personaId: null,
        nextRunAt: null,
        lastRunAt: null,
        persona: null,
        defaults: { slots: ['09:00', '19:00'], note: '' },
      }
    }
    return {
      id: automation.id,
      accountId: automation.accountId,
      enabled: automation.enabled,
      postsPerDay: automation.postsPerDay,
      ctaRate: automation.ctaRate,
      bioRate: automation.bioRate,
      withImages: automation.withImages,
      preferredTimes: automation.preferredTimes,
      timezone: automation.timezone,
      personaId: automation.personaId,
      nextRunAt: automation.nextRunAt,
      lastRunAt: automation.lastRunAt,
      persona: null,
      defaults: { slots: ['09:00', '19:00'], note: '' },
    }
  }
}
