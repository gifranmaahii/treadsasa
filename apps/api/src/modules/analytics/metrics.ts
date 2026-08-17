/**
 * Metrics domain (ADR-0010) — SATU sumber formula, JANGAN tulis ulang inline.
 * Dua definisi Engagement Rate per level (CONTEXT.md):
 * - Post ER  = engagement / views  (learning loop & baseline)
 * - Account ER = engagement / impressions (persen, 1 desimal; dashboard)
 */
export function postEngagementRate(engagement: number, views: number): number {
  if (!views || views <= 0) return 0
  return Number((engagement / views).toFixed(4))
}

export function accountEngagementRate(engagement: number, impressions: number): number {
  if (!impressions || impressions <= 0) return 0
  return Math.round((engagement / impressions) * 100 * 10) / 10
}

/** Post ER versi persen (snapshot post analytics): eng / views, persen 1 desimal. */
export function postEngagementRatePercent(engagement: number, views: number): number {
  if (!views || views <= 0) return 0
  return Math.round((engagement / views) * 100 * 10) / 10
}

export function followersDelta(previous: number | null | undefined, current: number): number {
  if (previous == null) return 0
  return current - previous
}
