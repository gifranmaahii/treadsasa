import { Module } from '@nestjs/common'
import { BullModule } from '@nestjs/bullmq'
import { LlmController } from './llm.controller'
import { ReferenceAnalysisService } from './reference-analysis.service'
import { ThreadsProfileService } from './threads-profile.service'
import { LLMClient } from './llm.client'
import { TrendingProvider } from './trending.provider'
import { ThreadsModule } from '../threads/threads.module'
import { AuthModule } from '../auth/auth.module'
// DDD foundation (ticket 01): ports + adapters
import {
  AccountRepository,
  AiPersonaRepository,
  AiAutomationRepository,
  AiAutomationSkipRepository,
  MediaRepository,
  PublishLimitPort,
  LlmLogPort,
  TrendingSearchPort,
  AiLearningRunRepository,
  PostRepository,
  ScheduledPostRepository,
  QueuePort,
} from './ports'
import {
  PrismaAccountRepository,
  PrismaPersonaRepository,
  PrismaAutomationRepository,
  PrismaAutomationSkipRepository,
  PrismaLearningRunRepository,
  PrismaMediaRepository,
  PrismaPostRepository,
  PrismaScheduledPostRepository,
  PrismaLlmLogAdapter,
  BullQueueAdapter,
  LLMClientAdapter,
  LLMClientPort,
  ThreadsPublishLimitAdapter,
  TrendingProviderAdapter,
} from './adapters'
import {
  GenerateDraftUseCase,
  GenerateFromPersonaUseCase,
  RefreshTrendingUseCase,
  UpsertAutomationUseCase,
  CancelAutomationUseCase,
  RefillScheduleUseCase,
  RunSlotUseCase,
  LearningDailyUseCase,
  CtaReplyUseCase,
  PersonaUseCases,
  RewriteDraftUseCase,
  HumanizeDraftUseCase,
} from './usecases'
import { LlmOrchestrator, AutomationOrchestrator } from './orchestrator'

@Module({
  imports: [
    BullModule.registerQueue({ name: 'ai-automation' }),
    BullModule.registerQueue({ name: 'post-publish' }),
    BullModule.registerQueue({ name: 'analytics-fetch' }),
    ThreadsModule,
    AuthModule,
  ],
  controllers: [LlmController],
  providers: [
      ReferenceAnalysisService,
    ThreadsProfileService,
    LLMClient,
    TrendingProvider,
    // Fondasi DDD: port → adapter (ticket 01)
    { provide: AccountRepository, useClass: PrismaAccountRepository },
    { provide: AiPersonaRepository, useClass: PrismaPersonaRepository },
    { provide: AiAutomationRepository, useClass: PrismaAutomationRepository },
    RewriteDraftUseCase,
    HumanizeDraftUseCase,
    { provide: AiLearningRunRepository, useClass: PrismaLearningRunRepository },
    { provide: PostRepository, useClass: PrismaPostRepository },
    { provide: ScheduledPostRepository, useClass: PrismaScheduledPostRepository },
    { provide: QueuePort, useClass: BullQueueAdapter },
    { provide: LLMClientPort, useClass: LLMClientAdapter },
    { provide: TrendingSearchPort, useClass: TrendingProviderAdapter },
    { provide: AiAutomationSkipRepository, useClass: PrismaAutomationSkipRepository },
    { provide: MediaRepository, useClass: PrismaMediaRepository },
    { provide: PublishLimitPort, useClass: ThreadsPublishLimitAdapter },
    { provide: LlmLogPort, useClass: PrismaLlmLogAdapter },
    // Use cases generation (ticket 03)
    GenerateDraftUseCase,
    GenerateFromPersonaUseCase,
    RefreshTrendingUseCase,
    UpsertAutomationUseCase,
    CancelAutomationUseCase,
    RefillScheduleUseCase,
    RunSlotUseCase,
    LearningDailyUseCase,
    CtaReplyUseCase,
    PersonaUseCases,
    // Orchestrators (ticket 06 — koordinasi tanpa business logic)
    LlmOrchestrator,
    AutomationOrchestrator,
  ],
  exports: [
    ReferenceAnalysisService,
    ThreadsProfileService,
    LLMClient,

    AccountRepository,
    AiPersonaRepository,
    AiAutomationRepository,
    AiLearningRunRepository,
    PostRepository,
    ScheduledPostRepository,
    QueuePort,
    LLMClientPort,
    GenerateDraftUseCase,
    GenerateFromPersonaUseCase,
    RefreshTrendingUseCase,
    UpsertAutomationUseCase,
    CancelAutomationUseCase,
    RefillScheduleUseCase,
    RunSlotUseCase,
    LearningDailyUseCase,
    LlmOrchestrator,
    AutomationOrchestrator,
    PublishLimitPort,
    CtaReplyUseCase,
    PersonaUseCases,
    AiAutomationSkipRepository,
  ],
})
export class LlmModule {}
