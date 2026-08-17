import type { ScheduledPost, ScheduleStatus } from '@prisma/client'

/** Port repository scheduled post — slot terjadwal milik automation. */
export abstract class ScheduledPostRepository {
  abstract listPending(accountId: string): Promise<ScheduledPost[]>
  abstract markJobComplete(id: string, status: ScheduleStatus, jobId?: string): Promise<ScheduledPost>
  abstract delete(id: string): Promise<ScheduledPost>
  abstract create(data: {
    postId: string
    userId: string
    accountId: string
    scheduledAt: Date
  }): Promise<ScheduledPost>
  abstract setJobId(id: string, jobId: string): Promise<ScheduledPost>
  abstract slotTaken(accountId: string, automationId: string, fromMs: number): Promise<number[]>
  abstract findBySlotMinute(
    accountId: string,
    automationId: string,
    scheduledAt: Date,
  ): Promise<ScheduledPost | null>
}
