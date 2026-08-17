import { Module } from '@nestjs/common'
import { BullModule } from '@nestjs/bullmq'
import { ScheduleController } from './schedule.controller'
import { ScheduleService } from './schedule.service'
import { LlmModule } from '../llm/llm.module'

@Module({
  imports: [LlmModule, BullModule.registerQueue({ name: 'post-publish' })],
  controllers: [ScheduleController],
  providers: [ScheduleService],
  exports: [ScheduleService],
})
export class ScheduleModule {}
