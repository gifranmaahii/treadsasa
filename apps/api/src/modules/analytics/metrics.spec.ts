import {
  postEngagementRate,
  postEngagementRatePercent,
  accountEngagementRate,
  followersDelta,
} from './metrics'

describe('metrics (ADR-0010)', () => {
  describe('postEngagementRate', () => {
    it('computes engagement / views with 4 decimals', () => {
      expect(postEngagementRate(14, 100)).toBe(0.14)
      expect(postEngagementRate(1, 3)).toBe(0.3333)
    })

    it('returns 0 for zero/negative views', () => {
      expect(postEngagementRate(10, 0)).toBe(0)
      expect(postEngagementRate(10, -5)).toBe(0)
    })
  })

  describe('postEngagementRatePercent', () => {
    it('computes percent on views basis with 1 decimal', () => {
      expect(postEngagementRatePercent(14, 100)).toBe(14)
      expect(postEngagementRatePercent(1, 3)).toBe(33.3)
    })

    it('returns 0 for zero views', () => {
      expect(postEngagementRatePercent(10, 0)).toBe(0)
    })
  })

  describe('accountEngagementRate', () => {
    it('computes percent with 1 decimal (dashboard style)', () => {
      expect(accountEngagementRate(14, 100)).toBe(14)
      expect(accountEngagementRate(1, 3)).toBe(33.3)
    })

    it('returns 0 for zero impressions', () => {
      expect(accountEngagementRate(10, 0)).toBe(0)
    })
  })

  describe('followersDelta', () => {
    it('returns current - previous', () => {
      expect(followersDelta(1000, 1050)).toBe(50)
      expect(followersDelta(1000, 950)).toBe(-50)
    })

    it('returns 0 when no previous snapshot', () => {
      expect(followersDelta(null, 100)).toBe(0)
      expect(followersDelta(undefined, 100)).toBe(0)
    })
  })
})
