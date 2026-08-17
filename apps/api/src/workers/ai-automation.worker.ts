import { shouldCancelJob } from './job-cancel'
import {
  Processor,
  WorkerHost,
  InjectQueue,
  OnWorkerEvent,
} from '@nestjs/bullmq'
import { Logger, OnApplicationBootstrap } from '@nestjs/common'
import { Job, Queue } from 'bullmq'
import { ReferenceAnalysisService } from '../modules/llm/reference-analysis.service'
import { ThreadsProfileService } from '../modules/llm/threads-profile.service'
import { AnalyzeReferenceDto } from '../modules/llm/dto/reference.dto'
import {
  RefillScheduleUseCase,
  RunSlotUseCase,
  LearningDailyUseCase,
  RefreshTrendingUseCase,
} from '../modules/llm/usecases'
import { AutomationOrchestrator } from '../modules/llm/orchestrator'

const HORIZON_DAYS = 3

interface RunSlotData {
  type: 'run-slot'
  accountId: string
  automationId: string
  slotTime: string
  slotIndex: number
}

interface RefillData {
  type: 'refill'
  accountId: string
  automationId: string
}

interface LearningDailyData {
  type: 'learning-daily'
  accountId: string
  personaId?: string
}

interface TrendingData {
  type: 'trending'
  personaId: string
}

type AiAutomationJobData =
  | RunSlotData
  | RefillData
  | LearningDailyData
  | TrendingData
  | { type: 'reference-analyze'; userId: string; dto: AnalyzeReferenceDto }
  | { type: 'persona-analyze'; userId: string; url: string; accountId?: string | null }

@Processor('ai-automation')
export class AiAutomationWorker extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(AiAutomationWorker.name)

  /** Mutex per-akun: serialisasi job refill/run-slot utk akun yang sama (anti double-post saat
   *  dua job memproses horizon yang sama bersamaan — dedupe existing rawan race). */
  private readonly accountLocks = new Map<string, Promise<unknown>>()

  constructor(
    private referenceAnalysis: ReferenceAnalysisService,
    private threadsProfile: ThreadsProfileService,
    private refillUseCase: RefillScheduleUseCase,
    private runSlotUseCase: RunSlotUseCase,
    private learningUseCase: LearningDailyUseCase,
    private refreshTrendingUseCase: RefreshTrendingUseCase,
    private automationOrchestrator: AutomationOrchestrator,
    @InjectQueue('ai-automation') private automationQueue: Queue,
  ) {
    super()
  }

  /** Jalankan fn dalam lock per-akun: job berikutnya utk akun sama menunggu yang pertama selesai. */
  private withAccountLock<T>(accountId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.accountLocks.get(accountId) ?? Promise.resolve()
    const next = prev.then(fn, fn)
    // Bersihkan referensi setelah selesai (hindari retensi memori Map yang membesar)
    this.accountLocks.set(accountId, next.catch(() => undefined))
    return next
  }



  /** Daily bootstrap: enqueue refill (pre-gen 3 hari) + learning-daily utk semua automation enabled. */
  async onApplicationBootstrap() {
    try {
      await this.automationOrchestrator.bootstrap()
    } catch (err) {
      this.logger.error(`Failed to bootstrap ai-automation: ${(err as Error).message}`)
    }
  }

  async process(job: Job<AiAutomationJobData>): Promise<any> {
    const data = job.data
    if (data.type === 'run-slot') {
      // DDD use case (trusted internal path): re-validasi slot + anti-double-post.
      // Serialisasi per-akun: tunggu refill/run-slot lain selesai dulu → re-check existing.
      return this.withAccountLock(data.accountId, () =>
        this.runSlotUseCase.execute({
          automationId: data.automationId,
          slotTime: data.slotTime,
          slotIndex: data.slotIndex,
        }),
      )
    }
    if (data.type === 'refill') {
      return this.withAccountLock(data.accountId, () =>
        this.refillUseCase.execute({ automationId: data.automationId }),
      )
    }
    if (data.type === 'learning-daily') {
      // DDD use case (trusted internal path) — learning loop domain (ADR-0009)
      return this.learningUseCase.execute({ accountId: data.accountId })
    }
    if (data.type === 'trending') {
      // DDD use case (trusted path) — satu jalur trending (ADR-0010)
      return this.refreshTrendingUseCase.execute(data.personaId)
    }
    if (data.type === 'reference-analyze') {
      // Async LLM analysis (scrape Apify + LLM 90–120s) — hasil via job.returnvalue utk polling FE
      const result = await this.referenceAnalysis.runAnalysis(data.userId, data.dto, job.id as string)
      return { result }
    }
    if (data.type === 'persona-analyze') {
      const result = await this.threadsProfile.analyzeAndCreatePersona(
        data.userId,
        data.url,
        job.id as string,
        data.accountId ?? undefined,
      )
      return { result }
    }
    throw new Error('Invalid ai-automation job data')
  }
}
