"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { formatNumber } from "@/lib/utils"
import {
  Users,
  Eye,
  TrendingUp,
  Heart,
  MessageCircle,
  Repeat2,
  TrendingDown,
} from "lucide-react"

interface OverviewCardData {
  followers: number
  followersDelta: number
  impressions: number
  engagementRate: number
  likes: number
  replies: number
  reposts: number
  postsCount: number
}

interface OverviewCardsProps {
  data?: OverviewCardData
  loading?: boolean
  lastUpdated?: string | null
  period?: string
}

const periodLabels: Record<string, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
}

export function OverviewCards({ data, loading, lastUpdated, period = "7d" }: OverviewCardsProps) {
  if (loading) {
    return (
      <div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="h-full">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-4" />
              </CardHeader>
              <CardContent>
                <Skeleton className="mb-1 h-8 w-20" />
                <Skeleton className="h-3 w-16" />
                <Skeleton className="mt-1 h-4 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    )
  }

  const cards = [
    {
      title: "Followers",
      value: data?.followers ?? 0,
      delta: data?.followersDelta,
      icon: Users,
      format: true,
    },
    {
      title: "Impressions",
      value: data?.impressions ?? 0,
      icon: Eye,
      format: true,
      delta: null,
    },
    {
      title: "Likes",
      value: data?.likes ?? 0,
      icon: Heart,
      format: true,
      delta: null,
    },
    {
      title: "Replies",
      value: data?.replies ?? 0,
      icon: MessageCircle,
      format: true,
      delta: null,
    },
    {
      title: "Reposts",
      value: data?.reposts ?? 0,
      icon: Repeat2,
      format: true,
      delta: null,
    },
    {
      title: "Engagement Rate",
      value: data?.engagementRate ?? 0,
      icon: TrendingUp,
      suffix: "%",
      format: false,
      delta: null,
    },
  ]

  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {cards.map((card) => (
          <Card key={card.title} className="h-full">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-surface-500">
                {card.title}
              </CardTitle>
              <card.icon className="h-4 w-4 text-surface-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {card.format ? formatNumber(card.value) : card.value}
                {card.suffix}
              </div>
              {card.delta !== null && card.delta !== undefined ? (
                <p
                  className={`mt-1 flex items-center gap-1 text-xs ${
                    card.delta >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-red-600 dark:text-red-400"
                  }`}
                >
                  {card.delta >= 0 ? (
                    <TrendingUp className="h-3 w-3" />
                  ) : (
                    <TrendingDown className="h-3 w-3" />
                  )}
                  {card.delta >= 0 ? "+" : ""}
                  {card.delta}
                  <span className="text-surface-400">vs last period</span>
                </p>
              ) : (
                // Reserve slot delta: tinggi sama utk semua kartu (tidak mengarang data)
                <p className="mt-1 h-4 text-xs text-transparent" aria-hidden="true">
                  &nbsp;
                </p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-end gap-2 text-xs text-surface-400">
        <span>{periodLabels[period] || "Last 7 days"}</span>
        {lastUpdated && <span>&middot; Updated {lastUpdated}</span>}
      </div>
    </div>
  )
}
