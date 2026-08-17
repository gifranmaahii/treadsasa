import {
  Controller,
  Get,
  Patch,
  Delete,
  Post,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common'
import { ScheduleService } from './schedule.service'
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard'
import { CurrentUser } from '../../common/decorators/current-user.decorator'

@Controller('schedule')
@UseGuards(JwtAuthGuard)
export class ScheduleController {
  constructor(private scheduleService: ScheduleService) {}

  @Get()
  findAll(
    @CurrentUser('id') userId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('accountId') accountId?: string,
    @Query('status') status?: string,
  ) {
    const statusFilter = status ? status.split(',') : undefined
    return this.scheduleService.findAll(userId, startDate, endDate, accountId, statusFilter)
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.scheduleService.findOne(id, userId)
  }

  @Patch(':id')
  reschedule(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
    @Body('scheduledAt') scheduledAt: string,
  ) {
    return this.scheduleService.reschedule(id, userId, scheduledAt)
  }

  @Delete(':id')
  cancel(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.scheduleService.cancel(id, userId)
  }

  @Post(':id/publish-now')
  publishNow(
    @Param('id') id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.scheduleService.publishNow(id, userId)
  }
}
