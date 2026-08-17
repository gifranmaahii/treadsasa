import { Injectable } from '@nestjs/common'
import { PrismaService } from '../../../config/database/prisma.service'
import { AccountRepository } from '../ports'

/** Implementasi AccountRepository via Prisma — ownership akun (IDOR guard). */
@Injectable()
export class PrismaAccountRepository extends AccountRepository {
  constructor(private readonly prisma: PrismaService) {
    super()
  }

  async findOwned(userId: string, accountId: string): Promise<boolean> {
    const account = await this.prisma.account.findFirst({
      where: { id: accountId, userId },
      select: { id: true },
    })
    return !!account
  }

  findWithToken(accountId: string) {
    return this.prisma.account.findUnique({
      where: { id: accountId },
      select: {
        userId: true,
        providerAccountId: true,
        accessToken: true,
        threadsTokenStatus: true,
      },
    })
  }

  async updateFollowerCount(accountId: string, count: number): Promise<void> {
    await this.prisma.account
      .update({ where: { id: accountId }, data: { threadsFollowerCount: count } })
      .then(() => undefined)
  }

  async markTokenExpired(accountId: string): Promise<void> {
    await this.prisma.account
      .update({ where: { id: accountId }, data: { threadsTokenStatus: 'EXPIRED' } })
      .then(() => undefined)
  }
}
