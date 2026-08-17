import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../config/database/prisma.service'
import type { AiAutomation } from '@prisma/client'
import {
  AiAutomationRepository,
  type AutomationUpsertInput,
  type AutomationWithContext,
} from '../ports'

/**
 * Implementasi AiAutomationRepository via Prisma.
 * NOTE (ticket 04): row-lock `$transaction(lockMode: 'update')` utk upsert
 * diselesaikan di Automation lifecycle ticket — skeleton ini hanya query dasar.
 */
@Injectable()
export class PrismaAutomationRepository extends AiAutomationRepository {
  constructor(private readonly prisma: PrismaService) {
    super()
  }

  findForAccount(accountId: string): Promise<AiAutomation | null> {
    return this.prisma.aiAutomation.findFirst({ where: { accountId } })
  }

  findIdsForAccount(accountId: string): Promise<string[]> {
    return this.prisma.aiAutomation
      .findMany({ where: { accountId }, select: { id: true } })
      .then((rows) => rows.map((r) => r.id))
  }

  findByPersona(personaId: string): Promise<AiAutomation | null> {
    return this.prisma.aiAutomation.findFirst({ where: { personaId } })
  }

  findEnabled(): Promise<AiAutomation[]> {
    return this.prisma.aiAutomation.findMany({ where: { enabled: true } })
  }

  async findByIdWithContext(id: string): Promise<AutomationWithContext | null> {
    const row = await this.prisma.aiAutomation.findUnique({
      where: { id },
      include: { persona: true, account: true },
    })
    if (!row) return null
    const { persona, account, ...automation } = row
    return {
      automation,
      persona: persona
        ? {
            id: persona.id,
            displayName: persona.displayName,
            personaType: persona.personaType,
            niche: persona.niche,
            voiceStyle: persona.voiceStyle,
            bio: persona.bio,
            language: persona.language,
            targetAudience: persona.targetAudience,
            learningNotes: persona.learningNotes,
            goals: persona.goals,
            links: persona.links,
            trendingCache: persona.trendingCache,
            trendingFetchedAt: persona.trendingFetchedAt,
            trendNote: persona.trendNote,
            trendNoteExpiresAt: persona.trendNoteExpiresAt,
          }
        : null,
      account: account
        ? {
            userId: account.userId,
            providerAccountId: account.providerAccountId,
            accessToken: account.accessToken,
            threadsTokenStatus: account.threadsTokenStatus,
          }
        : null,
    }
  }

  updateLastRunAt(id: string): Promise<void> {
    return this.prisma.aiAutomation
      .update({ where: { id }, data: { lastRunAt: new Date() } })
      .then(() => undefined)
  }

  async upsert(input: AutomationUpsertInput): Promise<AiAutomation> {
    const { userId, accountId, ...data } = input
    // Row-lock (SELECT ... FOR UPDATE): dua upsert konkuren tidak lost-update.
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "AiAutomation" WHERE "userId" = ${userId} AND "accountId" = ${accountId} FOR UPDATE`
      return tx.aiAutomation.upsert({
        where: { userId_accountId: { userId, accountId } },
        create: { userId, accountId, ...data },
        update: { ...data },
        include: { persona: true },
      })
    })
  }

  /** Upsert dengan row-lock + return existing (untuk keputusan scheduleChanged dalam lock yang sama). */
  async upsertWithLock(
    input: AutomationUpsertInput,
  ): Promise<{ existing: AiAutomation | null; saved: AiAutomation }> {
    const { userId, accountId, ...data } = input
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "AiAutomation" WHERE "userId" = ${userId} AND "accountId" = ${accountId} FOR UPDATE`
      const existing = await tx.aiAutomation.findFirst({ where: { userId, accountId } })
      const saved = await tx.aiAutomation.upsert({
        where: { userId_accountId: { userId, accountId } },
        create: { userId, accountId, ...data },
        update: { ...data },
        include: { persona: true },
      })
      return { existing, saved }
    })
  }
}
