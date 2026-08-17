import type { AiPersona, Prisma } from '@prisma/client'

/**
 * Port repository persona — inbound contract utk use case.
 * Abstract class (bukan interface) supaya bisa dipakai sebagai token DI Nest
 * sekaligus type. Implementasi: adapters/PrismaPersonaRepository.
 */
export abstract class AiPersonaRepository {
  abstract findById(id: string): Promise<AiPersona | null>
  abstract findByUserId(userId: string, accountId?: string): Promise<AiPersona[]>
  abstract findActiveByAccount(accountId: string): Promise<AiPersona | null>
  abstract findActiveAll(): Promise<AiPersona[]>
  abstract setInactiveExcept(userId: string, accountId: string | null, keepId: string): Promise<void>
  abstract create(data: Prisma.AiPersonaCreateInput): Promise<AiPersona>
  abstract update(id: string, data: Prisma.AiPersonaUpdateInput): Promise<AiPersona>
  abstract delete(id: string): Promise<AiPersona>
}
