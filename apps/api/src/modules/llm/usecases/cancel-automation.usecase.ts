import { Injectable } from '@nestjs/common'
import { AccountRepository, QueuePort } from '../ports'
import { UseCaseError } from './llm-drafts.helper'

/** Use case murni: cancel semua job automation akun (prefix + zombie via automationId). */
@Injectable()
export class CancelAutomationUseCase {
  constructor(
    private readonly accountRepo: AccountRepository,
    private readonly queue: QueuePort,
  ) {}

  async execute(userId: string, accountId: string): Promise<{ cancelledJobs: number }> {
    if (!(await this.accountRepo.findOwned(userId, accountId))) {
      throw new UseCaseError(404, 'Account not found')
    }
    const cancelledJobs = await this.queue.cancelJobs(accountId)
    return { cancelledJobs }
  }
}
