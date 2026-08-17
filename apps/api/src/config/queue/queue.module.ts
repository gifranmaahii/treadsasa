import { Global, Module } from '@nestjs/common'
import { BullModule } from '@nestjs/bullmq'

@Global()
@Module({
  imports: [
    BullModule.registerQueue(
      { name: 'post-publish' },
      { name: 'analytics-fetch' },
      { name: 'ai-automation' },
    ),
  ],
  exports: [BullModule],
})
export class QueueModule {}
