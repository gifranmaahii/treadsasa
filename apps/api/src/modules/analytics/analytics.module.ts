import { Module } from '@nestjs/common'
import { BullModule } from '@nestjs/bullmq'
import { AnalyticsController } from './analytics.controller'
import { AnalyticsService } from './analytics.service'
import { AnalyticsUseCase } from './usecases/analytics.usecase'
import { AnalyticsSnapshotRepository, AnalyticsInsightsPort } from './ports'
import { PrismaAnalyticsSnapshotRepository } from './adapters/prisma-analytics-snapshot.repository'
import { ThreadsInsightsAdapter } from './adapters/threads-insights.adapter'
import { ThreadsModule } from '../threads/threads.module'
import { AuthModule } from '../auth/auth.module'
import { LlmModule } from '../llm/llm.module'

@Module({
  imports: [ThreadsModule, AuthModule, LlmModule, BullModule.registerQueue({ name: 'analytics-fetch' })],
  controllers: [AnalyticsController],
  providers: [
    AnalyticsService,
    AnalyticsUseCase,
    { provide: AnalyticsSnapshotRepository, useClass: PrismaAnalyticsSnapshotRepository },
    { provide: AnalyticsInsightsPort, useClass: ThreadsInsightsAdapter },
  ],
  exports: [AnalyticsService, AnalyticsUseCase],
})
export class AnalyticsModule {}
