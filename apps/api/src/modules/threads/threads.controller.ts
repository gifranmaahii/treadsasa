import { Controller, Get, Query, UseGuards } from '@nestjs/common'
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard'
import { CurrentUser } from '../../common/decorators/current-user.decorator'

@Controller('threads')
@UseGuards(JwtAuthGuard)
export class ThreadsController {
  @Get('location-search')
  async searchLocation(
    @CurrentUser('id') _userId: string,
    @Query('q') _query: string,
  ) {
    return { data: [], disabled: true, reason: 'location_tagging_disabled' }
  }
}
