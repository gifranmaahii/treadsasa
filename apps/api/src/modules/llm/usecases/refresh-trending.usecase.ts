import { Injectable } from '@nestjs/common'
import type { Prisma } from '@prisma/client'
import { AiPersonaRepository, QueuePort, TrendingSearchPort } from '../ports'
import type { TrendingItem } from '../trending.provider'

const CACHE_TTL_MS = 24 * 60 * 60 * 1000

export interface TrendingStatusResponse {
  personaId: string
  items: TrendingItem[]
  fetchedAt: string | null
  fresh: boolean
  refreshing: boolean
  providerConfigured: boolean
  provider: 'tavily' | 'serper' | 'none'
  ttlHours: number
}
import { toPersonaContext } from '../context'
import { UseCaseError } from './llm-drafts.helper'
/** Use case murni: refresh trending cache persona (pakai repository langsung, tanpa context VO). */
@Injectable()
export class RefreshTrendingUseCase {
  constructor(
    private readonly personaRepo: AiPersonaRepository,
    private readonly trending: TrendingSearchPort,
    private readonly queue: QueuePort,
  ) {}

  /** Baca cache trending persona; stale/kosong → enqueue refresh (single path, ADR-0014). */
  async getForUser(userId: string, personaId: string): Promise<TrendingStatusResponse> {
    const persona = await this.personaRepo.findById(personaId)
    if (!persona || persona.userId !== userId) throw new UseCaseError(404, 'Persona not found')

    const cache = persona.trendingCache ?? []
    const items: TrendingItem[] = Array.isArray(cache) ? (cache as unknown as TrendingItem[]) : []
    const fetchedAt = persona.trendingFetchedAt
    const fresh = fetchedAt ? Date.now() - fetchedAt.getTime() < CACHE_TTL_MS : false
    const providerConfigured = this.trending.isConfigured

    if (!fresh && providerConfigured) {
      await this.queue.enqueueTrending(personaId)
    }

    return {
      personaId,
      items,
      fetchedAt: fetchedAt?.toISOString() ?? null,
      fresh,
      refreshing: !fresh && providerConfigured,
      providerConfigured,
      provider: this.trending.provider,
      ttlHours: CACHE_TTL_MS / 3_600_000,
    }
  }

  /** Enqueue refresh (dedupe jobId per hari). */
  async enqueue(personaId: string): Promise<boolean> {
    return this.queue.enqueueTrending(personaId)
  }

  async execute(personaId: string): Promise<TrendingItem[]> {
    const persona = await this.personaRepo.findById(personaId)
    if (!persona) throw new UseCaseError(404, 'Persona not found')

    const ctx = toPersonaContext(persona)
    const geo = ctx.properties.targetAudience?.geo?.trim() ?? ''
    const niche = ctx.properties.niche?.trim() ?? ''
    const query = [niche, geo].filter(Boolean).join(' ')

    const items = await this.trending.searchNews(query || 'trending', {
      country: geo,
      language: ctx.properties.language || 'id',
      maxResults: 6,
    })

    await this.personaRepo.update(personaId, {
      trendingCache: items as unknown as Prisma.InputJsonValue,
      trendingFetchedAt: new Date(),
    })

    return items
  }
}
