export interface DashboardOverview {
  followersCount: number
  followersChange: number       // % change
  totalImpressions: number
  impressionsChange: number
  engagementRate: number
  engagementChange: number
  totalPosts: number
  postsChange: number
  period: '7d' | '30d'
}

export interface PostAnalytics {
  threadsPostId: string
  text: string
  views: number
  likes: number
  replies: number
  reposts: number
  quotes: number
  publishedAt: string
}

export interface AnalyticsExport {
  type: 'csv' | 'pdf'
  accountId: string
  dateRange: { start: string; end: string }
}
