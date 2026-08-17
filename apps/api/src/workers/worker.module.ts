import { Module } from '@nestjs/common'
import { BullModule } from '@nestjs/bullmq'
import { ConfigModule } from '@nestjs/config'
import { DatabaseModule } from '../config/database/database.module'
import { AuthModule } from '../modules/auth/auth.module'
import { ThreadsModule } from '../modules/threads/threads.module'
import { LlmModule } from '../modules/llm/llm.module'
import { AnalyticsModule } from '../modules/analytics/analytics.module'
import { PublisherWorker } from './publisher.worker'
import { AnalyticsWorker } from './analytics.worker'
import { AiAutomationWorker } from './ai-automation.worker'

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
      },
    }),
    BullModule.registerQueue(
      { name: 'post-publish' },
      { name: 'analytics-fetch' },
      { name: 'ai-automation' },
    ),
    DatabaseModule,
    AuthModule,
    ThreadsModule,
    LlmModule,
    AnalyticsModule,
  ],
  providers: [
    PublisherWorker,
    AnalyticsWorker,
    AiAutomationWorker,
  ],
})
export class WorkerModule {}
