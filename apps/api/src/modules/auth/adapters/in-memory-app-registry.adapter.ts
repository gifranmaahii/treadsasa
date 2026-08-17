import { Injectable } from '@nestjs/common'
import { AppRegistryPort, type AppRegistryStats } from '../app-registry.port'
import { type ParsedAppConfig } from '../app-config'
import { activeIndex } from '../rotation'

/** Fallback degraded (P5): rotation di memori proses — valid utk single-replica, tidak shared lintas instance. */
@Injectable()
export class InMemoryAppRegistryAdapter extends AppRegistryPort {
  private cursor = -1

  constructor(private readonly config: ParsedAppConfig) {
    super()
  }

  private get total() {
    return this.config.apps.length
  }

  getClientId(): Promise<string> {
    // currentIndex = next-to-use (konsisten dgn Redis adapter)
    return Promise.resolve(this.config.apps[activeIndex(this.cursor + 1, this.total)].id)
  }

  getClientSecret(): Promise<string> {
    return Promise.resolve(this.config.apps[activeIndex(this.cursor + 1, this.total)].secret)
  }

  nextApp(): Promise<{ id: string; secret: string; index: number }> {
    this.cursor = activeIndex(this.cursor + 1, this.total)
    const app = this.config.apps[this.cursor]
    return Promise.resolve({ id: app.id, secret: app.secret, index: this.cursor })
  }

  getAppAt(index: number): Promise<{ id: string; secret: string }> {
    const idx = activeIndex(index, this.total)
    const app = this.config.apps[idx]
    return Promise.resolve({ id: app.id, secret: app.secret })
  }

  skipNext(): Promise<void> {
    this.cursor = activeIndex(this.cursor + 1, this.total)
    return Promise.resolve()
  }

  peekStats(): Promise<AppRegistryStats> {
    return Promise.resolve({
      totalApps: this.total,
      currentIndex: activeIndex(this.cursor + 1, this.total),
      redisBacked: false,
      mode: this.config.mode,
    })
  }
}
