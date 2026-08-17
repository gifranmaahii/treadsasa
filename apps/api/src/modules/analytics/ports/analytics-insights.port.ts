/** Port insight Threads (account + posts) — implementasi adapter decrypt + ThreadsClient. */
export abstract class AnalyticsInsightsPort {
  abstract getAccountInsights(
    providerAccountId: string,
    accessToken: string,
    period?: string,
    since?: string,
    until?: string,
  ): Promise<{ data: Array<{ name: string; total_value?: { value: number }; values?: Array<{ value: number }> }> }>
  abstract listPosts(
    providerAccountId: string,
    accessToken: string,
    limit?: number,
  ): Promise<{
    data: Array<{
      id: string
      text?: string
      media_type?: string
      media_url?: string
      permalink?: string
      timestamp?: string
    }>
  }>
  abstract getPostInsights(
    providerAccountId: string,
    accessToken: string,
    mediaId: string,
    metrics?: string[],
  ): Promise<{ data: Array<{ name: string; values?: Array<{ value: number }> }> }>
}
