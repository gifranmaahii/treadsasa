import { Injectable } from '@nestjs/common'
import {
  AccountRepository,
  AiAutomationRepository,
  AiPersonaRepository,
  PostRepository,
  QueuePort,
  ScheduledPostRepository,
  type AutomationUpsertInput,
} from '../ports'
import { isSlotInPreferredTimes, nextRunAt, defaultTimeSlots } from '../audience-timing'
import { assertValidTimes } from '../dto/automation.dto'
import { UseCaseError } from './llm-drafts.helper'
import type { AiAutomation } from '@prisma/client'

export interface UpsertAutomationInput {
  userId: string
  accountId: string
  personaId?: string
  enabled?: boolean
  postsPerDay?: number
  ctaRate?: number
  bioRate?: number
  withImages?: boolean
  preferredTimes?: string[]
  timezone?: string
}

export interface AutomationResponse {
  id: string
  accountId: string
  enabled: boolean
  postsPerDay: number
  ctaRate: number
  bioRate: number
  withImages: boolean
  preferredTimes: string[]
  timezone: string
  personaId: string | null
  nextRunAt: Date | null
  lastRunAt: Date | null
  persona?: { id: string; displayName: string; personaType: string } | null
  defaults?: { slots: string[]; note: string }
}

/**
 * Use case murni: siklus hidup konfigurasi automation (upsert + enable/disable).
 * Anti-double-post: perubahan jadwal → cancel job + scheduled pending yang tidak
 * cocok di-DRAFT/CANCELLED (perilaku identik AutomationService lama).
 */
@Injectable()
export class UpsertAutomationUseCase {
  constructor(
    private readonly accountRepo: AccountRepository,
    private readonly automationRepo: AiAutomationRepository,
    private readonly personaRepo: AiPersonaRepository,
    private readonly scheduledPostRepo: ScheduledPostRepository,
    private readonly postRepo: PostRepository,
    private readonly queue: QueuePort,
  ) {}

  async execute(input: UpsertAutomationInput): Promise<AutomationResponse> {
    const { userId, accountId } = input

    // ── Ownership (IDOR guard, sama dgn v1 assertAccountOwnership) ──
    if (!(await this.accountRepo.findOwned(userId, accountId))) {
      throw new UseCaseError(404, 'Account not found')
    }

    // ── Validasi (sama dgn AutomationService.upsert) ──
    if (input.preferredTimes !== undefined) {
      try {
        assertValidTimes(input.preferredTimes)
      } catch (err) {
        throw new UseCaseError(400, (err as Error).message)
      }
    }
    if (input.postsPerDay !== undefined && (input.postsPerDay < 1 || input.postsPerDay > 10)) {
      throw new UseCaseError(400, 'postsPerDay must be between 1 and 10')
    }
    if (input.ctaRate !== undefined && ![0, 20, 50].includes(input.ctaRate)) {
      throw new UseCaseError(400, 'ctaRate must be one of 0, 20, 50')
    }
    if (input.bioRate !== undefined && ![0, 20, 50].includes(input.bioRate)) {
      throw new UseCaseError(400, 'bioRate must be one of 0, 20, 50')
    }

    const existing = await this.automationRepo.findForAccount(accountId)
    if (input.enabled === true && !input.personaId && !existing?.personaId) {
      throw new UseCaseError(400, 'personaId is required when enabling automation')
    }
    const existingForLock = existing

    // ── Resolve nilai akhir ──
    const timezone = input.timezone ?? existing?.timezone ?? 'Asia/Jakarta'
    const preferredTimes = input.preferredTimes ?? existing?.preferredTimes ?? []
    const postsPerDay = input.postsPerDay ?? existing?.postsPerDay ?? 1
    const ctaRate = input.ctaRate ?? existing?.ctaRate ?? 20
    const bioRate = input.bioRate ?? existing?.bioRate ?? 20
    const withImages = input.withImages ?? existing?.withImages ?? false
    const enabled = input.enabled ?? existing?.enabled ?? false

    let personaId = input.personaId ?? existing?.personaId ?? null
    if (input.personaId) {
      const owned = await this.personaRepo.findByUserId(userId)
      if (!owned.some((p) => p.id === input.personaId)) {
        throw new UseCaseError(400, 'Persona not found or does not belong to user')
      }
    }
    if (!personaId) {
      const active = (await this.personaRepo.findByUserId(userId, accountId)).find((p) => p.isActive)
      personaId = active?.id ?? null
    }
    if (!personaId) {
      throw new UseCaseError(400, 'personaId is required — create a persona first')
    }

    const nextRun: Date | null = enabled
      ? nextRunAt(
          preferredTimes.length > 0 ? preferredTimes : defaultTimeSlots({ timezone }).slots,
          timezone,
        )
      : null

    const payload: AutomationUpsertInput = {
      userId,
      accountId,
      personaId,
      enabled,
      postsPerDay,
      ctaRate,
      bioRate,
      withImages,
      preferredTimes,
      timezone,
      nextRunAt: nextRun,
    }

    // ── Persist (row-lock di adapter; existing dibaca dalam lock yang sama) ──
    const { existing: lockedExisting, saved: automation } = await this.automationRepo.upsertWithLock(
      payload,
    )
    const effectiveExisting = lockedExisting ?? existingForLock

    // ── Scheduler side-effects (parity v1: kegagalan queue tidak menggagalkan save) ──
    try {
    if (automation.enabled) {
      const scheduleChanged =
        !!effectiveExisting &&
        (effectiveExisting.postsPerDay !== postsPerDay ||
          effectiveExisting.timezone !== timezone ||
          JSON.stringify(effectiveExisting.preferredTimes) !== JSON.stringify(preferredTimes))
      if (scheduleChanged) {
        const cancelledJobs = await this.queue.cancelJobs(accountId)
        const cancelledPosts = await this.cancelObsoleteScheduled(
          automation.id,
          accountId,
          timezone,
          preferredTimes.slice(0, postsPerDay),
        )
        this.log(cancelledJobs, cancelledPosts, accountId)
      }
      await this.queue.enqueueRefill({ id: automation.id, accountId, timezone })
    } else {
      const cancelledJobs = await this.queue.cancelJobs(accountId)
      const cancelledPosts = await this.cancelAutoPosts(accountId)
      this.log(cancelledJobs, cancelledPosts, accountId)
    }
    } catch {
      // Queue/Redis error: config sudah tersimpan — jangan gagalkan request (parity v1).
    }

    return this.toResponse(automation)
  }

  /** Scheduled PENDING yang slotnya tidak cocok → post DRAFT + ScheduledPost CANCELLED + hapus publish job. */
  private async cancelObsoleteScheduled(
    automationId: string,
    accountId: string,
    timezone: string,
    times: string[],
  ): Promise<number> {
    const pending = await this.scheduledPostRepo.listPending(accountId)
    let cancelled = 0
    for (const sp of pending) {
      // Hanya sentuh slot milik automation ini (post.automationId) — port listPending belum include post,
      // jadi filter oleh automationId dilakukan via post repo lookup di bawah.
      if (isSlotInPreferredTimes(sp.scheduledAt, timezone, times)) continue
      const post = await this.postRepo.findById(sp.postId)
      if (!post || post.automationId !== automationId || post.status === 'DRAFT') continue
      await this.postRepo.upsertStatus(sp.postId, 'DRAFT')
      await this.scheduledPostRepo.markJobComplete(sp.id, 'CANCELLED')
      await this.queue.removePublishJob(sp.postId)
      cancelled++
    }
    return cancelled
  }

  /** Bulk-cancel post AI pending saat disable: post → DRAFT, ScheduledPost dihapus, publish job di-remove. */
  private async cancelAutoPosts(accountId: string): Promise<number> {
    const pending = await this.scheduledPostRepo.listPending(accountId)
    let cancelled = 0
    for (const sp of pending) {
      const post = await this.postRepo.findById(sp.postId)
      if (!post?.automationId || post.status === 'DRAFT') continue
      await this.queue.removePublishJob(sp.postId)
      await this.postRepo.upsertStatus(sp.postId, 'DRAFT')
      await this.scheduledPostRepo.delete(sp.id)
      cancelled++
    }
    return cancelled
  }

  private log(cancelledJobs: number, cancelledPosts: number, accountId: string) {
    // Logging dilakukan orchestrator/controller; use case tidak menulis log langsung (murni).
    void cancelledJobs
    void cancelledPosts
    void accountId
  }

  private toResponse(a: AiAutomation & { persona?: unknown }): AutomationResponse {
    const persona = a.persona as
      | { id: string; displayName: string; personaType: string }
      | undefined
    const defaults = defaultTimeSlots({ timezone: a.timezone })
    return {
      id: a.id,
      accountId: a.accountId,
      enabled: a.enabled,
      postsPerDay: a.postsPerDay,
      ctaRate: a.ctaRate,
      bioRate: a.bioRate,
      withImages: a.withImages,
      preferredTimes: a.preferredTimes,
      timezone: a.timezone,
      personaId: a.personaId,
      nextRunAt: a.nextRunAt,
      lastRunAt: a.lastRunAt,
      persona: persona ?? null,
      defaults: {
        slots: defaults.slots,
        note: defaults.note,
      },
    }
  }
}
