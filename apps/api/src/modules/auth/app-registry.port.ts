import { Injectable } from '@nestjs/common'

export interface AppRegistryStats {
  totalApps: number
  currentIndex: number
  redisBacked: boolean
  mode: 'single' | 'multi'
}

/** Port AppRegistry — rotation multi Meta app (ADR-0016). Implementasi: Redis & InMemory adapter. */
@Injectable()
export abstract class AppRegistryPort {
  abstract getClientId(): Promise<string>
  abstract getClientSecret(): Promise<string>
  /** Ambil app berikutnya (rotate) — return index agar callback bisa exchange dgn app yang sama. */
  abstract nextApp(): Promise<{ id: string; secret: string; index: number }>
  /** Ambil app by index — dipakai callback OAuth (state membawa appIndex). */
  abstract getAppAt(index: number): Promise<{ id: string; secret: string }>
  abstract skipNext(): Promise<void>
  abstract peekStats(): Promise<AppRegistryStats>
}
