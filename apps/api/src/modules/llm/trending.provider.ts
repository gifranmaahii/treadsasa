import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios from 'axios'

export interface TrendingItem {
  title: string
  url: string
  source: string
  publishedAt: string | null
}

export interface TrendingSearchOptions {
  country?: string
  language?: string
  maxResults?: number
}

/** Domain sumber lokal (Indonesia) untuk memprioritaskan konteks budaya/referensi lokal. */
const LOCAL_DOMAINS = [
  'detik.com',
  'cnnindonesia.com',
  'kompas.com',
  'tempo.co',
  'cnbcindonesia.com',
  'katadata.co.id',
  'antaranews.com',
  'tribunnews.com',
]

const REQUEST_TIMEOUT_MS = 15_000

function extractSource(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url.split('/')[0] ?? url
  }
}

function dedupe(items: TrendingItem[], maxResults: number): TrendingItem[] {
  const seen = new Set<string>()
  const out: TrendingItem[] = []
  for (const item of items) {
    if (!item.title || !item.url) continue
    if (seen.has(item.url)) continue
    seen.add(item.url)
    out.push(item)
    if (out.length >= maxResults) break
  }
  return out
}

@Injectable()
export class TrendingProvider {
  private readonly logger = new Logger(TrendingProvider.name)
  private readonly tavilyKey: string | null
  private readonly serperKey: string | null

  constructor(config: ConfigService) {
    this.tavilyKey = config.get<string>('TAVILY_API_KEY') || null
    this.serperKey = config.get<string>('SERPER_API_KEY') || null
    const status = this.tavilyKey
      ? `Trending: configured (tavily${this.serperKey ? ' + serper fallback' : ' only'})`
      : this.serperKey
        ? 'Trending: configured (serper only)'
        : 'Trending: NOT configured (TAVILY_API_KEY / SERPER_API_KEY kosong) — fitur mati graceful'
    this.logger.log(status)
  }

  /** Provider utama yang tersedia untuk laporan status (tavily preferred). */
  get provider(): 'tavily' | 'serper' | 'none' {
    if (this.tavilyKey) return 'tavily'
    if (this.serperKey) return 'serper'
    return 'none'
  }

  get isConfigured(): boolean {
    return Boolean(this.tavilyKey || this.serperKey)
  }

  /** Cari berita/artikel terbaru — Tavily primary, Serper fallback. */
  async searchNews(query: string, options: TrendingSearchOptions = {}): Promise<TrendingItem[]> {
    const maxResults = options.maxResults ?? 6
    const errors: string[] = []

    if (this.tavilyKey) {
      try {
        const items = await this.searchTavily(query, options, maxResults)
        this.logger.log(`Tavily: ${items.length} trending item untuk query "${query}"`)
        return items
      } catch (err: any) {
        const msg = `Tavily gagal: ${err?.message ?? err}`
        errors.push(msg)
        this.logger.warn(`${msg} — coba fallback Serper`)
      }
    }

    if (this.serperKey) {
      try {
        const items = await this.searchSerper(query, options, maxResults)
        this.logger.log(`Serper (fallback): ${items.length} trending item untuk query "${query}"`)
        return items
      } catch (err: any) {
        errors.push(`Serper gagal: ${err?.message ?? err}`)
        this.logger.warn(`Serper gagal: ${err?.message ?? err}`)
      }
    }

    if (!this.tavilyKey && !this.serperKey) {
      throw new Error('Trending tidak dikonfigurasi: TAVILY_API_KEY / SERPER_API_KEY kosong')
    }
    throw new Error(`Semua provider trending gagal: ${errors.join(' | ')}`)
  }

  private async searchTavily(
    query: string,
    options: TrendingSearchOptions,
    maxResults: number,
  ): Promise<TrendingItem[]> {
    const response = await axios.post(
      'https://api.tavily.com/search',
      {
        query,
        topic: 'news',
        time_range: 'day',
        search_depth: 'basic',
        max_results: maxResults,
        include_domains: LOCAL_DOMAINS,
        include_raw_content: false,
      },
      {
        headers: { Authorization: `Bearer ${this.tavilyKey}` },
        timeout: REQUEST_TIMEOUT_MS,
      },
    )
    const results: Array<{ title?: string; url?: string; published_date?: string }> =
      response.data?.results ?? []
    return dedupe(
      results
        .filter((r) => r.title && r.url)
        .map((r) => ({
          title: (r.title as string).trim(),
          url: r.url as string,
          source: extractSource(r.url as string),
          publishedAt: r.published_date ?? null,
        })),
      maxResults,
    )
  }

  private async searchSerper(
    query: string,
    options: TrendingSearchOptions,
    maxResults: number,
  ): Promise<TrendingItem[]> {
    const response = await axios.post(
      'https://google.serper.dev/news',
      {
        q: query,
        gl: options.country?.toLowerCase() === 'indonesia' ? 'id' : options.country ?? 'id',
        hl: options.language ?? 'id',
        tbs: 'qdr:d', // 24 jam terakhir
        num: maxResults,
      },
      {
        headers: { 'X-API-KEY': this.serperKey },
        timeout: REQUEST_TIMEOUT_MS,
      },
    )
    const results: Array<{ title?: string; link?: string; source?: string; date?: string }> =
      response.data?.news ?? []
    return dedupe(
      results
        .filter((r) => r.title && r.link)
        .map((r) => ({
          title: (r.title as string).trim(),
          url: r.link as string,
          source: r.source ?? extractSource(r.link as string),
          publishedAt: r.date ?? null,
        })),
      maxResults,
    )
  }
}
