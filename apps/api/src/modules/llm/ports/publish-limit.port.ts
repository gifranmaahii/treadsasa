/** Port cek rate limit publishing Meta (sebelum enqueue publish). */
export abstract class PublishLimitPort {
  abstract getRemaining(
    providerAccountId: string,
    accessToken: string,
  ): Promise<{ remaining: number }>
}
