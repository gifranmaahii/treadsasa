import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common'
import { AnalyticsService } from './analytics.service'
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard'
import { CurrentUser } from '../../common/decorators/current-user.decorator'

@Controller('analytics')
@UseGuards(JwtAuthGuard)
export class AnalyticsController {
  constructor(private analyticsService: AnalyticsService) {}

  @Get('overview')
  getOverview(
    @CurrentUser('id') userId: string,
    @Query('period') period: '7d' | '30d' | '90d' = '7d',
    @Query('accountId') accountId?: string,
  ) {
    return this.analyticsService.getOverview(userId, period, accountId)
  }

  @Get('posts')
  listPostAnalytics(
    @CurrentUser('id') userId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('accountId') accountId?: string,
  ) {
    return this.analyticsService.listPostAnalytics(
      userId,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20,
      accountId,
    )
  }

  @Get('posts/:threadsPostId')
  getPostAnalytics(
    @Param('threadsPostId') threadsPostId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.analyticsService.getPostAnalytics(threadsPostId, userId)
  }
}
