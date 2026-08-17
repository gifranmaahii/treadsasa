"use client"

import { useState, useEffect } from "react"
import { OverviewCards } from "@/components/dashboard/overview-cards"
import { EngagementChart } from "@/components/dashboard/engagement-chart"
import { RecentPostsList } from "@/components/dashboard/recent-posts-list"
import { UpcomingScheduled } from "@/components/dashboard/upcoming-scheduled"
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar"
import { useActiveAccount } from "@/hooks/use-active-account"
import { formatTime } from "@/lib/utils"
import {
  fetchDashboardOverview,
  fetchSchedule,
} from "@/lib/api-client"
import type {
  DashboardOverview,
  EngagementTrend,
  PostWithMetrics,
  ScheduledPost,
} from "@/types"

function todayRange() {
  const start = new Date()
  start.setDate(start.getDate() - 7)
  const end = new Date()
  end.setDate(end.getDate() + 14)
  return {
    start: start.toISOString().split("T")[0],
    end: end.toISOString().split("T")[0],
  }
}

export default function DashboardPage() {
  const { activeAccount, accounts, dashboardScope, loading: accountLoading } = useActiveAccount()
  const [dataLoading, setDataLoading] = useState(false)
  const [period, setPeriod] = useState<"7d" | "30d" | "90d">("7d")
  const [overview, setOverview] = useState<DashboardOverview | undefined>()
  const [trend, setTrend] = useState<EngagementTrend[]>([])
  const [posts, setPosts] = useState<PostWithMetrics[]>([])
  const [scheduled, setScheduled] = useState<ScheduledPost[]>([])
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)

  const loading = accountLoading || dataLoading
  const isCollectingData = !loading && overview && overview.syncStatus === "pending"
  const isEmpty = !loading && overview && overview.syncStatus === "empty"

  useEffect(() => {
    if (accountLoading || !activeAccount) return

    const accountId = dashboardScope === "all" ? undefined : activeAccount.id
    let cancelled = false

    async function load() {
      setDataLoading(true)
      try {
        const [overviewData, scheduleData] = await Promise.all([
          fetchDashboardOverview(accountId, period).catch(() => null),
          fetchSchedule(accountId, todayRange().start, todayRange().end).catch(
            () => [],
          ),
        ])

        if (cancelled) return

        if (overviewData) {
          setOverview({
            followers: overviewData.followers ?? 0,
            followersDelta: overviewData.followersDelta ?? 0,
            impressions: overviewData.impressions ?? 0,
            engagementRate: overviewData.engagementRate ?? 0,
            likes: overviewData.likes ?? 0,
            replies: overviewData.replies ?? 0,
            reposts: overviewData.reposts ?? 0,
            quotes: overviewData.quotes ?? 0,
            postsCount: overviewData.postsCount ?? 0,
            period: overviewData.period ?? ("7d" as const),
            syncStatus: overviewData.syncStatus,
          })
          setTrend(
            Array.isArray(overviewData.engagementTrend)
              ? overviewData.engagementTrend
              : [],
          )
          setLastUpdated(formatTime(new Date()))
        } else {
          setOverview(undefined)
          setTrend([])
          setLastUpdated(null)
        }

        setPosts(
          Array.isArray(overviewData.recentPosts)
            ? overviewData.recentPosts
            : [],
        )
        setScheduled(
          Array.isArray(scheduleData)
            ? scheduleData
                .filter((s) => s.status === "PENDING")
                .sort(
                  (a, b) =>
                    new Date(a.scheduledAt ?? 0).getTime() -
                    new Date(b.scheduledAt ?? 0).getTime(),
                )
                .slice(0, 5) // widget dashboard: maks 5 item (drill-down → /calendar)
            : [],
        )
      } catch {
        if (!cancelled) {
          setOverview(undefined)
          setTrend([])
          setPosts([])
          setScheduled([])
        }
      } finally {
        if (!cancelled) setDataLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [activeAccount, accountLoading, dashboardScope, period])

  if (accountLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <div className="h-12 w-12 animate-pulse rounded-full bg-surface-200 dark:bg-surface-700" />
          <div className="space-y-2">
            <div className="h-6 w-48 animate-pulse rounded bg-surface-200 dark:bg-surface-700" />
            <div className="h-4 w-32 animate-pulse rounded bg-surface-200 dark:bg-surface-700" />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-lg border border-surface-200 p-4 dark:border-surface-800">
              <div className="mb-2 h-4 w-24 animate-pulse rounded bg-surface-200 dark:bg-surface-700" />
              <div className="h-8 w-20 animate-pulse rounded bg-surface-200 dark:bg-surface-700" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (!activeAccount) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50">
            Dashboard
          </h1>
        </div>
        <div className="flex flex-col items-center gap-2 py-16 text-center">
          <p className="text-surface-500">
            Connect a Threads account to see your dashboard.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Account header */}
      <div className="flex items-center gap-4">
        {dashboardScope === "all" ? (
          <Avatar className="h-12 w-12">
            <AvatarFallback>A</AvatarFallback>
          </Avatar>
        ) : (
          <Avatar className="h-12 w-12">
            {activeAccount.threadsProfilePic ? (
              <AvatarImage src={activeAccount.threadsProfilePic} alt={activeAccount.threadsUsername} />
            ) : null}
            <AvatarFallback>
              {(activeAccount.threadsUsername || "?").charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
        )}
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50">
            {dashboardScope === "all" ? "All accounts" : (activeAccount.threadsName || activeAccount.threadsUsername || "Dashboard")}
          </h1>
          <p className="text-sm text-surface-500">
            {dashboardScope === "all" ? (
              <span>{accounts.length} accounts connected</span>
            ) : (
              <>
                @{activeAccount.threadsUsername}
                {accounts.length > 1 && (
                  <span className="ml-2 text-xs text-surface-400">
                    &middot; {accounts.length} accounts connected
                  </span>
                )}
              </>
            )}
          </p>
        </div>
      </div>

      {isCollectingData ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-surface-300 py-12 text-center dark:border-surface-700">
          <div className="h-10 w-10 animate-pulse rounded-full bg-primary-100 dark:bg-primary-900" />
          <p className="text-sm font-medium text-surface-600 dark:text-surface-400">
            Collecting your analytics data
          </p>
          <p className="max-w-md text-xs text-surface-400">
            Your Threads account was just connected. Analytics data is being
            backfilled — check back in a few minutes once the initial sync is
            complete.
          </p>
        </div>
      ) : isEmpty ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-surface-300 py-12 text-center dark:border-surface-700">
          <p className="text-sm font-medium text-surface-600 dark:text-surface-400">
            Belum ada aktivitas dari Threads untuk akun ini dalam 7 hari terakhir.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="rounded-md bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700"
          >
            Refresh
          </button>
        </div>
      ) : (
        <>
          <OverviewCards data={overview} loading={loading} lastUpdated={lastUpdated} period={period} />

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 h-full">
              <EngagementChart data={trend} loading={loading} period={period} onPeriodChange={setPeriod} />
            </div>
            <div className="h-full">
              <UpcomingScheduled posts={scheduled} loading={loading} />
            </div>
          </div>

          <RecentPostsList posts={posts} loading={loading} />
        </>
      )}
    </div>
  )
}
