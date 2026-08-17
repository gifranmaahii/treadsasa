import { Injectable } from '@nestjs/common'
import { InjectQueue } from '@nestjs/bullmq'
import { Queue } from 'bullmq'
import { AppRegistryPort, type AppRegistryStats } from '../app-registry.port'
import { type ParsedAppConfig } from '../app-config'
import { activeIndex, nextIndex } from '../rotation'

const INDEX_KEY = 'app-registry:current-index'

/** Adapter Redis — INCR atomic (multi-instance aman). Koneksi reuse dari BullMQ queue client. */
@Injectable()
export class RedisAppRegistryAdapter extends AppRegistryPort {
  constructor(
    private readonly config: ParsedAppConfig,
    @InjectQueue('ai-automation') private readonly queue: Queue,
  ) {
    super()
  }

  private async client() {
    return (await this.queue.client) as unknown as {
      incr: (k: string) => Promise<number>
      get: (k: string) => Promise<string | null>
      set: (k: string, v: string) => Promise<unknown>
    }
  }

  private get total() {
    return this.config.apps.length
  }

  async getClientId(): Promise<string> {
    const idx = activeIndex((await this.peekStats()).currentIndex, this.total)
    return this.config.apps[idx].id
  }

  async getClientSecret(): Promise<string> {
    const idx = activeIndex((await this.peekStats()).currentIndex, this.total)
    return this.config.apps[idx].secret
  }

  async nextApp(): Promise<{ id: string; secret: string; index: number }> {
    const c = await this.client()
    const raw = await c.incr(INDEX_KEY)
    const idx = activeIndex(raw - 1, this.total)
    const app = this.config.apps[idx]
    return { id: app.id, secret: app.secret, index: idx }
  }

  async getAppAt(index: number): Promise<{ id: string; secret: string }> {
    const idx = activeIndex(index, this.total)
    const app = this.config.apps[idx]
    return { id: app.id, secret: app.secret }
  }

  async skipNext(): Promise<void> {
    const c = await this.client()
    // INCR sudah pre-advance saat authorize (stored = next-to-use).
    // skipNext → maju SATU dari app yang baru dipakai: nextIndex(raw - 1, total).
    const raw = Number((await c.get(INDEX_KEY)) ?? '0')
    const used = raw - 1
    await c.set(INDEX_KEY, String(nextIndex(used, this.total)))
  }

  async peekStats(): Promise<AppRegistryStats> {
    const c = await this.client()
    const raw = Number((await c.get(INDEX_KEY)) ?? '0')
    return {
      totalApps: this.total,
      currentIndex: activeIndex(raw, this.total),
      redisBacked: true,
      mode: this.config.mode,
    }
  }
}
