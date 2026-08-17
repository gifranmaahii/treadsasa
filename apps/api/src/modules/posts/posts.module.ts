import { Module } from '@nestjs/common'
import { LlmModule } from '../llm/llm.module'
import { PostsController } from './posts.controller'
import { PostsService } from './posts.service'
import { ThreadsModule } from '../threads/threads.module'

@Module({
  imports: [LlmModule, ThreadsModule],
  controllers: [PostsController],
  providers: [PostsService],
  exports: [PostsService],
})
export class PostsModule {}
