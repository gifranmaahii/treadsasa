import type { AiLearningRun, Prisma } from '@prisma/client'

/** Port repository learning run (riwayat summarization learning notes per akun). */
export abstract class AiLearningRunRepository {
  abstract create(data: Prisma.AiLearningRunUncheckedCreateInput): Promise<AiLearningRun>
  abstract listByAccount(accountId: string, limit?: number): Promise<AiLearningRun[]>
}
