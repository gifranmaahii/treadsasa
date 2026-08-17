import { Injectable } from '@nestjs/common'
import { TrendingProvider, type TrendingItem } from '../trending.provider'
import { TrendingSearchPort } from '../ports'

/** Adapter port trending → TrendingProvider (existing). */
@Injectable()
export class TrendingProviderAdapter extends TrendingSearchPort {
  constructor(private readonly trendingProvider: TrendingProvider) {
    super()
  }

  get isConfigured(): boolean {
    return this.trendingProvider.isConfigured
  }

  get provider(): 'tavily' | 'serper' | 'none' {
    return this.trendingProvider.provider
  }

  searchNews(
    query: string,
    options?: { country?: string; language?: string; maxResults?: number },
  ): Promise<TrendingItem[]> {
    return this.trendingProvider.searchNews(query, options)
  }
}
