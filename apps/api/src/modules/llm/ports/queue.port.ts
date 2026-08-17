/** Port queue — abstraksi BullMQ utk use case (enqueue publish/refill, cancel jobs). */
export interface EnqueuePublishInput {
  postId: string
  accountId: string
  userId: string
  scheduledAt: Date
}

export interface EnqueueRunSlotInput {
  jobId: string
  delay: number
  accountId: string
  automationId: string
  slotTime: string
  slotIndex: number
}

export abstract class QueuePort {
  abstract enqueuePublish(input: EnqueuePublishInput): Promise<string | undefined>
  abstract enqueueRefill(
    automation: { id: string; accountId: string; timezone: string },
    delayMs?: number,
  ): Promise<string | undefined>
  abstract enqueueRunSlot(input: EnqueueRunSlotInput): Promise<void>
  abstract enqueueLearning(
    automation: { accountId: string; timezone: string },
    delayMs?: number,
  ): Promise<string | undefined>
  abstract enqueueAnalytics(accountId: string, delayMs?: number): Promise<string | undefined>
  abstract enqueueAnalyticsPost(postId: string, accountId: string): Promise<void>
  abstract enqueuePublishNow(postId: string, accountId: string, userId: string): Promise<string | undefined>
  abstract enqueueTrending(personaId: string): Promise<boolean>
  abstract cancelJobs(accountId: string): Promise<number>
  abstract removePublishJob(postId: string): Promise<void>
}
