import { Module } from '@nestjs/common'
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core'
import { ConfigModule } from '@nestjs/config'
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler'
import { BullModule } from '@nestjs/bullmq'

import { AuthModule } from './modules/auth/auth.module'
import { AccountsModule } from './modules/accounts/accounts.module'
import { PostsModule } from './modules/posts/posts.module'
import { ScheduleModule } from './modules/schedule/schedule.module'
import { AnalyticsModule } from './modules/analytics/analytics.module'
import { MediaModule } from './modules/media/media.module'
import { LlmModule } from './modules/llm/llm.module'
import { ExportModule } from './modules/export/export.module'
import { WebhooksModule } from './modules/webhooks/webhooks.module'
import { ThreadsModule } from './modules/threads/threads.module'
import { HealthModule } from './modules/health/health.module'
import { DatabaseModule } from './config/database/database.module'
import { StorageModule } from './config/storage/storage.module'
import { QueueModule } from './config/queue/queue.module'

import { GlobalExceptionFilter } from './common/filters/global-exception.filter'
import { LoggingInterceptor } from './common/interceptors/logging.interceptor'
import { JwtAuthGuard } from './common/guards/jwt-auth.guard'

@Module({
  imports: [
    // ── Global Configuration ──
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),

    // ── Rate Limiting ──
    ThrottlerModule.forRoot([{
      ttl: 60_000,    // 1 minute window
      limit: 100,     // 100 requests per minute
    }]),

    // ── Queue (Redis / BullMQ) ──
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
      },
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 100,
        removeOnFail: 50,
      },
    }),

    // ── Core Infrastructure ──
    DatabaseModule,
    StorageModule,
    QueueModule,

    // ── Feature Modules ──
    AuthModule,
    AccountsModule,
    PostsModule,
    ScheduleModule,
    AnalyticsModule,
    MediaModule,
    LlmModule,
    ExportModule,
    WebhooksModule,
    ThreadsModule,
    HealthModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
  ],
})
export class AppModule {}
