import { Injectable } from '@nestjs/common'
import type { AiPersona } from '@prisma/client'
import {
  AccountRepository,
  AiAutomationRepository,
  AiPersonaRepository,
  MediaRepository,
  QueuePort,
} from '../ports'
import { CtaLink, ctaLinkType } from '../goals'
import { UseCaseError } from './llm-drafts.helper'
import { CreatePersonaDto, UpdatePersonaDto } from '../dto/persona.dto'
import { withTrendStateShape } from './persona-shape'

/**
 * PersonaUseCases — CRUD persona via ports (ADR-0014, menutup outlier ADR-0008).
 * Service lama dihapus; controller memanggil use cases ini.
 */
@Injectable()
export class PersonaUseCases {
  constructor(
    private readonly personaRepo: AiPersonaRepository,
    private readonly accountRepo: AccountRepository,
    private readonly automationRepo: AiAutomationRepository,
    private readonly mediaRepo: MediaRepository,
    private readonly queue: QueuePort,
  ) {}

  private assertCtaLinks(links: CtaLink[] | undefined) {
    if (!Array.isArray(links)) return
    for (const [i, l] of links.entries()) {
      const t = ctaLinkType(l)
      if (t !== 'bio' && !l?.url) {
        throw new UseCaseError(400, `CTA link #${i + 1} requires a URL (or choose type "Bio" for bio CTA)`)
      }
    }
  }

  async list(userId: string, accountId?: string) {
    const rows = await this.personaRepo.findByUserId(userId, accountId)
    return rows.map((p) => this.withTrendState(p))
  }

  async get(userId: string, id: string) {
    const row = await this.personaRepo.findById(id)
    if (!row || row.userId !== userId) throw new UseCaseError(404, 'Persona not found')
    return this.withTrendState(row)
  }

  async create(userId: string, dto: CreatePersonaDto) {
    this.assertCtaLinks(dto.links as CtaLink[] | undefined)
    const persona = await this.personaRepo.create({
      userId,
      accountId: dto.accountId ?? null,
      personaType: dto.personaType ?? 'other',
      displayName: dto.displayName,
      niche: dto.niche,
      voiceStyle: dto.voiceStyle,
      bio: dto.bio,
      language: dto.language,
      targetAudience: dto.targetAudience as never,
      learningNotes: (dto as { learningNotes?: string }).learningNotes ?? null,
      goals: dto.goals ?? [],
      links: (dto.links as never) ?? [],
      isActive: dto.isActive ?? true,
    } as never)
    if (persona.isActive && persona.accountId) {
      await this.personaRepo.setInactiveExcept(userId, persona.accountId, persona.id)
    }
    await this.queue.enqueueTrending(persona.id).catch(() => undefined)
    return this.withTrendState(persona)
  }

  async update(userId: string, id: string, dto: UpdatePersonaDto) {
    this.assertCtaLinks(dto.links as CtaLink[] | undefined)
    const existing = await this.get(userId, id)
    const data: Record<string, unknown> = {}
    if (dto.displayName !== undefined) data.displayName = dto.displayName
    if (dto.niche !== undefined) data.niche = dto.niche
    if (dto.voiceStyle !== undefined) data.voiceStyle = dto.voiceStyle
    if (dto.bio !== undefined) data.bio = dto.bio
    if (dto.language !== undefined) data.language = dto.language
    if (dto.targetAudience !== undefined) data.targetAudience = dto.targetAudience
    if (dto.learningNotes !== undefined) data.learningNotes = dto.learningNotes
    if (dto.isActive !== undefined) data.isActive = dto.isActive
    if (dto.accountId !== undefined) data.accountId = dto.accountId
    if (dto.goals !== undefined) data.goals = dto.goals
    if (dto.links !== undefined) data.links = dto.links
    if (dto.trendNote !== undefined) {
      data.trendNote = dto.trendNote
      data.trendNoteExpiresAt = dto.trendNote === null ? null : new Date(Date.now() + (dto.trendTtlDays ?? 7) * 86_400_000)
    }
    const persona = await this.personaRepo.update(id, data as never)
    if (persona.isActive && persona.accountId) {
      await this.personaRepo.setInactiveExcept(userId, persona.accountId, persona.id)
    }
    if (existing.accountId !== persona.accountId) {
      await this.queue.enqueueTrending(persona.id).catch(() => undefined)
    }
    return this.withTrendState(persona)
  }

  async remove(userId: string, id: string) {
    const persona = await this.get(userId, id)
    const usedBy = await this.automationRepo.findByPersona(id)
    if (usedBy?.enabled) {
      throw new UseCaseError(400, 'Cannot delete persona that is active in automation — disable automation first')
    }
    await this.personaRepo.delete(id)
    return { success: true, personaId: persona.id }
  }

  async getImageStock(userId: string, id: string) {
    const persona = await this.get(userId, id)
    const [total, locked] = await Promise.all([
      this.mediaRepo.countByPersona(persona.id),
      this.mediaRepo.countLockedByPersona(persona.id),
    ])
    return { total, locked, available: Math.max(total - locked, 0) }
  }

  private withTrendState<T extends AiPersona>(p: T) {
    return withTrendStateShape(p as AiPersona)
  }
}
