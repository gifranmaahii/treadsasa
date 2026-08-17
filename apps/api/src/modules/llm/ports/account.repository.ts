/** Port kepemilikan akun Threads — cek akun milik user (IDOR guard) + data token utk worker. */
export abstract class AccountRepository {
  abstract findOwned(userId: string, accountId: string): Promise<boolean>
  abstract findWithToken(accountId: string): Promise<{
    userId: string
    providerAccountId: string
    accessToken: string
    threadsTokenStatus: string
  } | null>
  abstract updateFollowerCount(accountId: string, count: number): Promise<void>
  abstract markTokenExpired(accountId: string): Promise<void>
}
