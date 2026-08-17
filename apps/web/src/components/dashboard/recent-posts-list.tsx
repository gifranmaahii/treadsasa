"use client"

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { truncate, formatRelativeTime, formatNumber } from "@/lib/utils"
import type { PostWithMetrics, PostStatus } from "@/types"
import {
  Heart,
  MessageCircle,
  Repeat2,
  Quote,
  Eye,
  ExternalLink,
} from "lucide-react"

interface RecentPostsListProps {
  posts?: PostWithMetrics[]
  loading?: boolean
}

const statusVariant: Record<PostStatus, "default" | "success" | "secondary" | "destructive" | "warning"> = {
  DRAFT: "secondary",
  SCHEDULED: "warning",
  PUBLISHING: "default",
  PUBLISHED: "success",
  FAILED: "destructive",
}

export function RecentPostsList({ posts, loading }: RecentPostsListProps) {
  if (loading) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-3 w-48" />
        </CardHeader>
        <CardContent className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-lg" />
          ))}
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent Posts</CardTitle>
        <CardDescription>
          Your latest published posts and their performance
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!posts || posts.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <p className="text-sm text-surface-500">No posts yet</p>
            <p className="text-xs text-surface-400">
              Create your first post in the Content Studio
            </p>
          </div>
        ) : (
          posts.map((post) => (
            <div
              key={post.id}
              className="group rounded-lg border border-surface-200 p-4 transition-colors hover:bg-surface-50 dark:border-surface-800 dark:hover:bg-surface-800/50"
            >
              <div className="mb-2 flex items-start justify-between gap-2">
                <div className="flex-1">
                  <p className="text-sm leading-relaxed text-surface-900 dark:text-surface-100">
                    {truncate(post.text, 120)}
                  </p>
                  {post.account && (
                    <span className="mt-1 inline-flex items-center gap-1 text-xs text-surface-400">
                      @{post.account.threadsUsername}
                    </span>
                  )}
                </div>
                <Badge variant={statusVariant[post.status]}>
                  {post.status}
                </Badge>
              </div>
              {post.metrics && (
                <div className="flex flex-wrap items-center gap-4 text-xs text-surface-500">
                  <span className="flex items-center gap-1">
                    <Eye className="h-3 w-3" />
                    {formatNumber(post.metrics.views)}
                  </span>
                  <span className="flex items-center gap-1">
                    <Heart className="h-3 w-3" />
                    {formatNumber(post.metrics.likes)}
                  </span>
                  <span className="flex items-center gap-1">
                    <MessageCircle className="h-3 w-3" />
                    {formatNumber(post.metrics.replies)}
                  </span>
                  <span className="flex items-center gap-1">
                    <Repeat2 className="h-3 w-3" />
                    {formatNumber(post.metrics.reposts)}
                  </span>
                  <span className="flex items-center gap-1">
                    <Quote className="h-3 w-3" />
                    {formatNumber(post.metrics.quotes)}
                  </span>
                </div>
              )}
              <div className="mt-2 flex items-center justify-between">
                <span className="text-xs text-surface-400">
                  {formatRelativeTime(post.createdAt)}
                </span>
                {post.permalink && (
                  <a
                    href={post.permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-xs text-primary-600 opacity-0 transition-opacity group-hover:opacity-100 dark:text-primary-400"
                  >
                    View on Threads
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  )
}
