import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  BadRequestException,
  HttpException,
  HttpStatus,
} from '@nestjs/common'
import { Logger } from '@nestjs/common'
import { GenerateDraftDto } from './dto/draft.dto'
import { PersonaUseCases } from './usecases'

import { ReferenceAnalysisService } from './reference-analysis.service'
import { ThreadsProfileService } from './threads-profile.service'
import { CreatePersonaDto, UpdatePersonaDto, GeneratePersonaDto } from './dto/persona.dto'
import { UpsertAutomationDto } from './dto/automation.dto'
import { AnalyzeReferenceDto, AnalyzeThreadsProfileDto, AnalyzeTrendDto } from './dto/reference.dto'
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard'
import { CurrentUser } from '../../common/decorators/current-user.decorator'
import { InjectQueue } from '@nestjs/bullmq'
import { Queue } from 'bullmq'
import {
  GenerateDraftUseCase,
  GenerateFromPersonaUseCase,
  RefreshTrendingUseCase,
  UpsertAutomationUseCase,
  CancelAutomationUseCase,
  RefillScheduleUseCase,
  RunSlotUseCase,
  UseCaseError,
} from './usecases'
import { LlmOrchestrator, AutomationOrchestrator } from './orchestrator'

@Controller('llm')
@UseGuards(JwtAuthGuard)
export class LlmController {
  private readonly logger = new Logger('LlmController')

  constructor(
    private personaUseCases: PersonaUseCases,
    private referenceAnalysisService: ReferenceAnalysisService,
    private threadsProfileService: ThreadsProfileService,
    private generateDraftUseCase: GenerateDraftUseCase,
    private generateFromPersonaUseCase: GenerateFromPersonaUseCase,
    private refreshTrendingUseCase: RefreshTrendingUseCase,
    private upsertAutomationUseCase: UpsertAutomationUseCase,
    private cancelAutomationUseCase: CancelAutomationUseCase,
    private refillScheduleUseCase: RefillScheduleUseCase,
    private runSlotUseCase: RunSlotUseCase,
    private llmOrchestrator: LlmOrchestrator,
    private automationOrchestrator: AutomationOrchestrator,
    @InjectQueue('ai-automation') private automationQueue: Queue,
  ) {}

  @Post('generate')
  generate(
    @CurrentUser('id') userId: string,
    @Body() dto: GenerateDraftDto,
  ) {
    return this.llmOrchestrator.generateDrafts(userId, dto)
  }

  // ── Jalur v2 (DDD use case, dual-path sementara — jadi primary di ticket 06) ──
  @Post('v2/generate')
  async generateV2(
    @CurrentUser('id') userId: string,
    @Body() dto: GenerateDraftDto,
  ) {
    try {
      const result = await this.generateDraftUseCase.execute({
        topic: dto.topic,
        tone: dto.tone,
        length: dto.length,
        context: dto.context,
      })
      return { drafts: result.drafts, meta: this.metaOf(result) }
    } catch (err) {
      throw this.toHttp(err)
    }
  }

  @Post('v2/generate-persona')
  async generatePersonaV2(
    @CurrentUser('id') userId: string,
    @Body() dto: GeneratePersonaDto,
  ) {
    try {
      await this.assertPersonaOwned(userId, dto.personaId)
      const result = await this.generateFromPersonaUseCase.execute({
        personaId: dto.personaId,
        topic: dto.topic,
        count: dto.count,
      })
      return { drafts: result.drafts, meta: this.metaOf(result) }
    } catch (err) {
      throw this.toHttp(err)
    }
  }

  @Post('v2/refresh-trending')
  async refreshTrendingV2(
    @CurrentUser('id') userId: string,
    @Body() dto: { personaId: string },
  ) {
    try {
      await this.assertPersonaOwned(userId, dto.personaId)
      const items = await this.refreshTrendingUseCase.execute(dto.personaId)
      return { items }
    } catch (err) {
      throw this.toHttp(err)
    }
  }

  @Put('v2/automation')
  async upsertAutomationV2(
    @CurrentUser('id') userId: string,
    @Body() dto: UpsertAutomationDto,
  ) {
    try {
      const result = await this.upsertAutomationUseCase.execute({
        userId,
        accountId: dto.accountId,
        personaId: dto.personaId,
        enabled: dto.enabled,
        postsPerDay: dto.postsPerDay,
        ctaRate: dto.ctaRate,
        bioRate: dto.bioRate,
        withImages: dto.withImages,
        preferredTimes: dto.preferredTimes,
        timezone: dto.timezone,
      })
      return result
    } catch (err) {
      throw this.toHttp(err)
    }
  }

  @Post('v2/automation/refill')
  async refillV2(
    @CurrentUser('id') userId: string,
    @Body() dto: { automationId: string },
  ) {
    try {
      return await this.refillScheduleUseCase.execute({ userId, automationId: dto.automationId })
    } catch (err) {
      throw this.toHttp(err)
    }
  }

  @Post('v2/automation/run-slot')
  async runSlotV2(
    @CurrentUser('id') userId: string,
    @Body() dto: { automationId: string; slotTime: string; slotIndex: number },
  ) {
    try {
      return await this.runSlotUseCase.execute({ userId, ...dto })
    } catch (err) {
      throw this.toHttp(err)
    }
  }

  @Post('v2/automation/cancel')
  async cancelAutomationV2(
    @CurrentUser('id') userId: string,
    @Body() dto: { accountId: string },
  ) {
    try {
      const result = await this.cancelAutomationUseCase.execute(userId, dto.accountId)
      return result
    } catch (err) {
      throw this.toHttp(err)
    }
  }

  /** Ownership check (IDOR guard) — persona harus milik user pemanggil, sama dgn jalur v1. */
  private async assertPersonaOwned(userId: string, personaId: string): Promise<void> {
    const owned = await this.personaUseCases.get(userId, personaId)
    if (!owned) throw new UseCaseError(404, 'Persona not found')
  }

  private metaOf(r: { model: string; tokensIn: number; tokensOut: number; durationMs: number }) {
    return {
      model: r.model,
      tokensIn: r.tokensIn,
      tokensOut: r.tokensOut,
      durationMs: r.durationMs,
    }
  }

  private toHttp(err: unknown): HttpException {
    if (err instanceof UseCaseError) {
      return new HttpException(err.message, err.statusCode)
    }
    this.logger.error(`v2 use case error: ${(err as Error).message}`)
    return new HttpException('AI content generation failed. Please try again.', HttpStatus.SERVICE_UNAVAILABLE)
  }

  @Post('generate-persona')
  generatePersona(
    @CurrentUser('id') userId: string,
    @Body() dto: GeneratePersonaDto,
  ) {
    return this.llmOrchestrator.generateFromPersona(userId, dto)
  }

  @Get('trending')
  getTrending(
    @CurrentUser('id') userId: string,
    @Query('personaId') personaId: string,
  ) {
    return this.refreshTrendingUseCase.getForUser(userId, personaId)
  }

  @Post('trending/refresh')
  async refreshTrending(
    @CurrentUser('id') userId: string,
    @Body() body: { personaId: string },
  ) {
    // Pastikan persona milik user, lalu enqueue job refresh (dedupe per hari)
    await this.refreshTrendingUseCase.getForUser(userId, body.personaId)
    const queued = await this.refreshTrendingUseCase.enqueue(body.personaId)
    return { queued, personaId: body.personaId }
  }

  @Get('persona')
  listPersonas(
    @CurrentUser('id') userId: string,
    @Query('accountId') accountId?: string,
  ) {
    return this.personaUseCases.list(userId, accountId)
  }

  @Get('persona/:id')
  getPersona(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    return this.personaUseCases.get(userId, id)
  }

  @Get('persona/:id/image-stock')
  getPersonaImageStock(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    return this.personaUseCases.getImageStock(userId, id)
  }

  @Post('persona')
  createPersona(
    @CurrentUser('id') userId: string,
    @Body() dto: CreatePersonaDto,
  ) {
    return this.personaUseCases.create(userId, dto)
  }

  @Patch('persona/:id')
  updatePersona(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdatePersonaDto,
  ) {
    return this.personaUseCases.update(userId, id, dto)
  }

  @Delete('persona/:id')
  removePersona(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    return this.personaUseCases.remove(userId, id)
  }

  @Get('automation')
  getAutomation(
    @CurrentUser('id') userId: string,
    @Query('accountId') accountId: string,
  ) {
    return this.automationOrchestrator.getAutomation(userId, accountId)
  }

  @Put('automation')
  upsertAutomation(
    @CurrentUser('id') userId: string,
    @Body() dto: UpsertAutomationDto,
  ) {
    return this.automationOrchestrator.upsertAutomation(userId, dto)
  }

  @Post('analyze-reference')
  async analyzeReference(
    @CurrentUser('id') userId: string,
    @Body() dto: AnalyzeReferenceDto,
  ) {
    // Async: enqueue → FE polling GET /llm/analyze-reference/:jobId
    // (sync lama kena timeout FE 30s karena scrape Apify + LLM butuh 90–120s)
    const job = await this.automationQueue.add(
      'reference-analyze',
      { type: 'reference-analyze', userId, dto },
      { removeOnComplete: false, removeOnFail: false },
    )
    return { jobId: job.id }
  }

  @Post('analyze-trend')
  async analyzeTrend(@Body() dto: AnalyzeTrendDto) {
    if (!dto.content?.trim()) {
      throw new BadRequestException('content tidak boleh kosong')
    }
    return this.referenceAnalysisService.analyzeTrend(dto.content.trim())
  }

  @Get('analyze-reference/:jobId')
  async getReferenceAnalysis(@Param('jobId') jobId: string) {
    const job = await this.automationQueue.getJob(jobId)
    if (!job) {
      return { status: 'failed', error: 'Job tidak ditemukan.' }
    }
    const state = await job.getState()
    if (state === 'completed') {
      const result = (job as unknown as { returnvalue?: unknown }).returnvalue as
        | { result?: unknown }
        | undefined
      if (result?.result == null) {
        return { status: 'failed', error: 'Hasil analisis tidak ditemukan.' }
      }
      return { status: 'done', result: result.result }
    }
    if (state === 'failed') {
      return { status: 'failed', error: this.jobErrorMessage(job.failedReason) }
    }
    return { status: 'pending' }
  }

  @Post('analyze-threads-profile')
  async analyzeThreadsProfile(
    @CurrentUser('id') userId: string,
    @Body() dto: AnalyzeThreadsProfileDto,
  ) {
    const job = await this.automationQueue.add(
      'persona-analyze',
      { type: 'persona-analyze', userId, url: dto.url, accountId: dto.accountId ?? null },
      { removeOnComplete: false, removeOnFail: false },
    )
    return { jobId: job.id }
  }

  @Get('analyze-threads-profile/:jobId')
  async getThreadsProfileAnalysis(@Param('jobId') jobId: string) {
    const job = await this.automationQueue.getJob(jobId)
    if (!job) {
      return { status: 'failed', error: 'Job tidak ditemukan.' }
    }
    const state = await job.getState()
    if (state === 'completed') {
      const result = (job as unknown as { returnvalue?: unknown }).returnvalue as
        | { result?: unknown }
        | undefined
      if (result?.result == null) {
        return { status: 'failed', error: 'Hasil analisis tidak ditemukan.' }
      }
      return { status: 'done', result: result.result }
    }
    if (state === 'failed') {
      return { status: 'failed', error: this.jobErrorMessage(job.failedReason) }
    }
    return { status: 'pending' }
  }

  private jobErrorMessage(reason?: string): string {
    const msg = (reason ?? '').trim()
    if (!msg) return 'Analisis gagal. Silakan coba lagi nanti.'
    // Ambil pesan Indonesia dari exception Nest (mis. BadRequestException message)
    const m = msg.match(/message:"([^"]+)"/)
    return m ? m[1] : msg
  }

  @Post('rewrite')
  rewrite(
    @CurrentUser('id') userId: string,
    @Body('text') text: string,
    @Body('tone') tone: string,
  ) {
    return this.llmOrchestrator.rewrite(userId, text, tone)
  }

  @Post('humanize')
  humanize(
    @CurrentUser('id') userId: string,
    @Body('text') text: string,
  ) {
    return this.llmOrchestrator.humanize(userId, text)
  }

  @Get('templates')
  getTemplates() {
    return this.llmOrchestrator.getTemplates()
  }
}
