"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { MessageSquare, Loader2, ChevronLeft, ChevronRight } from "lucide-react"
import { useActiveAccount } from "@/hooks/use-active-account"
import { fetchWebhookEvents } from "@/lib/api-client"

interface WebhookEvent {
  id: string
  eventType: string
  body: Record<string, unknown>
  processed: boolean
  createdAt: string
  account?: {
    id: string
    threadsUsername: string
    threadsName: string
  }
}

interface PaginationMeta {
  page: number
  limit: number
  total: number
  totalPages: number
}

export default function RepliesPage() {
  const { accounts, loading: accountsLoading } = useActiveAccount()
  const [events, setEvents] = useState<WebhookEvent[]>([])
  const [meta, setMeta] = useState<PaginationMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [processedFilter, setProcessedFilter] = useState<string>("all")

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      try {
        const params: Record<string, unknown> = { page, limit: 20 }
        if (processedFilter === "true") params.processed = true
        else if (processedFilter === "false") params.processed = false
        const res = await fetchWebhookEvents(params)
        if (!cancelled) {
          setEvents(res.data)
          setMeta(res.meta)
        }
      } catch {
        if (!cancelled) {
          setEvents([])
          setMeta(null)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [page, processedFilter])

  const eventTypeBadge = (type: string) => {
    const variants: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
      reply: "default",
      mention: "secondary",
      follow: "outline",
      status_update: "secondary",
    }
    return variants[type] ?? "outline"
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50">
          Replies
        </h1>
        <p className="text-sm text-surface-500">
          Incoming webhook events from your connected Threads accounts
        </p>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm font-medium">
              Recent Events
            </CardTitle>
            <CardDescription>
              List of replies, mentions, and other interactions
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Select
              value={processedFilter}
              onValueChange={(v) => {
                setProcessedFilter(v)
                setPage(1)
              }}
            >
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="All" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All events</SelectItem>
                <SelectItem value="false">Unprocessed</SelectItem>
                <SelectItem value="true">Processed</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-surface-400" />
            </div>
          ) : events.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <MessageSquare className="h-10 w-10 text-surface-300" />
              <p className="text-sm text-surface-500">No events yet</p>
              <p className="text-xs text-surface-400 max-w-md">
                Webhook events will appear here when your Threads accounts
                receive replies, mentions, or other interactions.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {events.map((event) => (
                <div
                  key={event.id}
                  className="flex items-start justify-between rounded-lg border border-surface-200 p-4 dark:border-surface-800"
                >
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant={eventTypeBadge(event.eventType)}>
                        {event.eventType}
                      </Badge>
                      {event.processed ? (
                        <Badge variant="outline" className="text-green-600">
                          Processed
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-amber-600">
                          Pending
                        </Badge>
                      )}
                    </div>
                    {event.account && (
                      <p className="text-xs text-surface-500">
                        @{event.account.threadsUsername}
                      </p>
                    )}
                    <p className="text-xs text-surface-400">
                      {new Date(event.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}

              {meta && meta.totalPages > 1 && (
                <div className="flex items-center justify-between pt-4">
                  <p className="text-xs text-surface-400">
                    Page {meta.page} of {meta.totalPages} ({meta.total} total)
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= (meta?.totalPages ?? 1)}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
