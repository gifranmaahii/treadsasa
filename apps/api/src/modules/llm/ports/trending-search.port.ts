import type { TrendingItem } from '../trending.provider'

/** Port pencarian trending (search news lokal/global) — implementasi TrendingProvider. */
export abstract class TrendingSearchPort {
  abstract searchNews(
    query: string,
    options?: { country?: string; language?: string; maxResults?: number },
  ): Promise<TrendingItem[]>

  /** Apakah API key trending (Tavily/Serper) sudah dikonfigurasi. */
  abstract get isConfigured(): boolean

  /** Provider aktif: 'tavily' | 'serper' | 'none'. */
  abstract get provider(): 'tavily' | 'serper' | 'none'
}
