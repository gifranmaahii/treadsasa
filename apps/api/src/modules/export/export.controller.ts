import {
  Controller,
  Get,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common'
import { Response } from 'express'
import { ExportService } from './export.service'
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard'
import { CurrentUser } from '../../common/decorators/current-user.decorator'

@Controller('export')
@UseGuards(JwtAuthGuard)
export class ExportController {
  constructor(private exportService: ExportService) {}

  @Get('csv')
  async exportCsv(
    @CurrentUser('id') userId: string,
    @Query('accountId') accountId: string | undefined,
    @Res() res: Response,
  ) {
    const result = await this.exportService.exportCsv(userId, accountId)

    res.setHeader('Content-Type', 'text/csv')
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`,
    )
    res.send(result.csv)
  }
}
