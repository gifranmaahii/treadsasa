import { Controller, Get } from '@nestjs/common'
import { Public } from '../../common/decorators/public.decorator'
import { PrismaService } from '../../config/database/prisma.service'
import { InjectQueue } from '@nestjs/bullmq'
import { Queue } from 'bullmq'
import { AppRegistryPort } from '../auth/app-registry.port'

@Controller('health')
export class HealthController {
  constructor(
    private prisma: PrismaService,
    @InjectQueue('ai-automation') private automationQueue: Queue,
    private appRegistry: AppRegistryPort,
  ) {}

  @Public()
  @Get()
  async check() {
    const result: Record<string, unknown> = {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      memoryUsage: process.memoryUsage().rss,
    }

    // Check database
    try {
      await this.prisma.$queryRaw`SELECT 1`
      result.database = 'connected'
    } catch {
      result.status = 'degraded'
      result.database = 'disconnected'
    }

    // Check Redis (queue client)
    try {
      const client = await this.automationQueue.client
      // PING via lower-level redis
      await (client as unknown as { ping: () => Promise<unknown> }).ping()
      result.redis = 'connected'
    } catch {
      result.status = 'degraded'
      result.redis = 'disconnected'
    }

    // AppRegistry (multi-app rotation, ADR-0016) — observability tanpa endpoint baru
    try {
      const stats = await this.appRegistry.peekStats()
      result.appRegistry = {
        mode: stats.mode,
        apps: stats.totalApps,
        currentIndex: stats.currentIndex,
        redisBacked: stats.redisBacked,
      }
    } catch {
      result.appRegistry = { mode: 'unavailable', apps: 0, currentIndex: -1, redisBacked: false }
    }

    return result
  }
}
