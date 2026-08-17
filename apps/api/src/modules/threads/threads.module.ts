import { Module } from '@nestjs/common'
import { ThreadsClient } from './threads.client'
import { ThreadsController } from './threads.controller'
import { AuthModule } from '../auth/auth.module'

@Module({
  imports: [AuthModule],
  controllers: [ThreadsController],
  providers: [ThreadsClient],
  exports: [ThreadsClient],
})
export class ThreadsModule {}
