"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDate, formatTime, truncate } from "@/lib/utils"
import type { ScheduledPost } from "@/types"
import { CalendarClock, ArrowRight } from "lucide-react"
import Link from "next/link"

interface UpcomingScheduledProps {
  posts?: ScheduledPost[]
  loading?: boolean
}

export function UpcomingScheduled({ posts, loading }: UpcomingScheduledProps) {
  if (loading) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-48" />
        </CardHeader>
        <CardContent className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-lg" />
          ))}
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-medium">
          Upcoming Scheduled
        </CardTitle>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/calendar" className="gap-1 text-xs">
            View all
            <ArrowRight className="h-3 w-3" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="flex-1 space-y-2 overflow-y-auto pb-4 max-h-[330px] min-h-0">
        {!posts || posts.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <CalendarClock className="h-8 w-8 text-surface-300 dark:text-surface-600" />
            <p className="text-sm text-surface-500">No scheduled posts</p>
            <p className="text-xs text-surface-400">
              Schedule your first post in Content Studio
            </p>
          </div>
        ) : (
          posts.map((item) => (
            <div
              key={item.id}
              className="flex items-start gap-3 rounded-lg border border-surface-200 p-3 dark:border-surface-800"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600 dark:bg-primary-950 dark:text-primary-400">
                <CalendarClock className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-surface-900 dark:text-surface-100">
                  {truncate(item.post.text, 80)}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0 text-xs text-surface-500">
                  {item.scheduledAt && (
                    <span>
                      {formatDate(item.scheduledAt)} at{" "}
                      {formatTime(item.scheduledAt)}
                    </span>
                  )}
                  {item.post.account?.threadsUsername && (
                    <span className="text-surface-400">
                      @{item.post.account.threadsUsername}
                    </span>
                  )}
                </p>
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  )
}
