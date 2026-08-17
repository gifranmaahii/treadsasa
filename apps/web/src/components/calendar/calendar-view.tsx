"use client"

import { useState, useEffect, useMemo, useCallback } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Calendar } from "@/components/ui/calendar"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDate, formatTime, truncate } from "@/lib/utils"
import type { ScheduledPost } from "@/types"

const STATUS_BADGE_VARIANT: Record<string, "warning" | "default" | "success" | "destructive"> = {
  PENDING: "warning",
  PROCESSING: "default",
  COMPLETED: "success",
  FAILED: "destructive",
  CANCELLED: "destructive",
}

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Scheduled",
  PROCESSING: "Processing",
  COMPLETED: "Published",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
}
import { CalendarDays, XCircle, Pencil, Film, CalendarPlus, Send, Plus, Clock, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useActiveAccount } from "@/hooks/use-active-account"
import {
  fetchSchedule,
  cancelSchedule,
  updatePost,
  rescheduleSchedule,
  publishNowSchedule,
} from "@/lib/api-client"
import { toast } from "sonner"
import { useRouter } from "next/navigation"
import { THREADS_LIMITS } from "@threadsage/shared"

export function CalendarView() {
  const { activeAccount, loading: accountLoading } = useActiveAccount()
  const router = useRouter()
  const [dataLoading, setDataLoading] = useState(false)
  const [posts, setPosts] = useState<ScheduledPost[]>([])
  const [date, setDate] = useState<Date | undefined>(new Date())
  const [visibleMonth, setVisibleMonth] = useState<Date>(() => new Date())
  const [view, setView] = useState<"month" | "week">("month")
  const [editing, setEditing] = useState<ScheduledPost | null>(null)
  const [editText, setEditText] = useState("")
  const [savingEdit, setSavingEdit] = useState(false)
  const [cancelling, setCancelling] = useState<ScheduledPost | null>(null)
  const [cancellingLoading, setCancellingLoading] = useState(false)
  const [rescheduling, setRescheduling] = useState<ScheduledPost | null>(null)
  const [rescheduleDate, setRescheduleDate] = useState("")
  const [rescheduleTime, setRescheduleTime] = useState("")
  const [reschedulingLoading, setReschedulingLoading] = useState(false)
  const [publishingId, setPublishingId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<string>("ALL")
  const [mobileCalOpen, setMobileCalOpen] = useState(false)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const tz = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, [])

  // Content calendar: navigasi ketat (bukan DOB picker 100 tahun).
  // Default RDP captionLayout=dropdown = today−100y → bisa 1942.
  const navBounds = useMemo(() => {
    const y = new Date().getFullYear()
    return {
      startMonth: new Date(y - 1, 0, 1),
      endMonth: new Date(y + 2, 11, 31),
    }
  }, [])

  const loading = accountLoading || dataLoading

  // Window data mengikuti bulan yang terlihat (bukan statis dari mount)
  const scheduleRange = useMemo(() => {
    const start = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() - 1, 1)
    const end = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 2, 0)
    return {
      start: start.toISOString().split("T")[0],
      end: end.toISOString().split("T")[0],
    }
  }, [visibleMonth])

  useEffect(() => {
    if (accountLoading || !activeAccount) return

    let cancelled = false

    async function load() {
      if (!activeAccount) return
      setDataLoading(true)
      try {
        const data = await fetchSchedule(
          activeAccount.id,
          scheduleRange.start,
          scheduleRange.end,
          "PENDING,PROCESSING,COMPLETED,FAILED,CANCELLED",
        )
        if (!cancelled) {
          setPosts(Array.isArray(data) ? data : [])
        }
      } catch {
        if (!cancelled) setPosts([])
      } finally {
        if (!cancelled) setDataLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [activeAccount, accountLoading, scheduleRange])

  // Filter status memengaruhi map indikator grid, list, dan week view
  const filteredPosts = useMemo(
    () => (statusFilter === "ALL" ? posts : posts.filter((p) => p.status === statusFilter)),
    [posts, statusFilter],
  )

  // Map tanggal → post (untuk indikator grid + panel tanggal terpilih)
  const postsByDate = useMemo(() => {
    const map = new Map<string, ScheduledPost[]>()
    for (const p of filteredPosts) {
      if (!p.scheduledAt) continue
      const key = new Date(p.scheduledAt).toDateString()
      const arr = map.get(key) ?? []
      arr.push(p)
      map.set(key, arr)
    }
    return map
  }, [filteredPosts])

  const dayBadge = useCallback(
    (day: Date) => {
      const n = postsByDate.get(day.toDateString())?.length ?? 0
      return n > 0 ? n : null
    },
    [postsByDate],
  )

  const handleCancel = async (scheduled: ScheduledPost) => {
    // Konfirmasi via Dialog in-app (bukan window.confirm)
    setCancelling(scheduled)
  }

  const confirmCancel = async () => {
    if (!cancelling) return
    setCancellingLoading(true)
    try {
      await cancelSchedule(cancelling.id)
      setPosts((prev) => prev.filter((p) => p.id !== cancelling.id))
      toast.success(
        cancelling.post?.automationId
          ? "Post dibatalkan — slot tidak akan diisi ulang oleh AI"
          : "Post terjadwal dibatalkan",
      )
      setCancelling(null)
    } catch {
      toast.error("Gagal membatalkan post")
    } finally {
      setCancellingLoading(false)
    }
  }

  const openReschedule = (scheduled: ScheduledPost) => {
    setRescheduling(scheduled)
    if (scheduled.scheduledAt) {
      const d = new Date(scheduled.scheduledAt)
      setRescheduleDate(d.toISOString().split("T")[0])
      setRescheduleTime(d.toTimeString().slice(0, 5))
    }
  }

  const confirmReschedule = async () => {
    if (!rescheduling) return
    const scheduledAt = new Date(`${rescheduleDate}T${rescheduleTime || "12:00"}`)
    if (Number.isNaN(scheduledAt.getTime())) {
      toast.error("Tanggal/jam tidak valid")
      return
    }
    if (scheduledAt.getTime() <= Date.now()) {
      toast.error("Waktu jadwal harus di masa depan")
      return
    }
    setReschedulingLoading(true)
    try {
      await rescheduleSchedule(rescheduling.id, scheduledAt.toISOString())
      setPosts((prev) =>
        prev.map((p) =>
          p.id === rescheduling.id ? { ...p, scheduledAt: scheduledAt.toISOString() } : p,
        ),
      )
      toast.success("Jadwal dipindahkan")
      setRescheduling(null)
    } catch {
      toast.error("Gagal memindahkan jadwal")
    } finally {
      setReschedulingLoading(false)
    }
  }

  const handlePublishNow = async (scheduled: ScheduledPost) => {
    setPublishingId(scheduled.id)
    try {
      await publishNowSchedule(scheduled.id)
      setPosts((prev) => prev.filter((p) => p.id !== scheduled.id))
      toast.success("Post masuk antrean publish sekarang")
    } catch {
      toast.error("Gagal publish — coba lagi")
    } finally {
      setPublishingId(null)
    }
  }

  const handleCreatePostAt = (day: Date) => {
    const iso = day.toISOString().split("T")[0]
    router.push(`/content?date=${iso}`)
  }

  const goToToday = () => {
    const today = new Date()
    setDate(today)
    setVisibleMonth(today)
  }

  // ── Drag & drop reschedule (HTML5 native, tanpa dependency) ──
  const handleDropOnDay = (day: Date) => {
    setDraggingId(null)
    if (!draggingId) return
    const target = posts.find((p) => p.id === draggingId)
    if (!target) return
    const targetDate = new Date(day)
    const prev = target.scheduledAt ? new Date(target.scheduledAt) : new Date()
    targetDate.setHours(prev.getHours(), prev.getMinutes(), 0, 0)
    // eslint-disable-next-line react-hooks/purity -- event handler boleh impure
    if (targetDate.getTime() <= Date.now()) {
      toast.error("Tidak bisa dipindah ke tanggal/jam lampau")
      return
    }
    void (async () => {
      try {
        await rescheduleSchedule(target.id, targetDate.toISOString())
        setPosts((prevPosts) =>
          prevPosts.map((p) =>
            p.id === target.id ? { ...p, scheduledAt: targetDate.toISOString() } : p,
          ),
        )
        toast.success("Post dipindahkan via drag")
      } catch {
        toast.error("Gagal memindahkan jadwal")
      }
    })()
  }

  const onDropOnCalendar = (e: React.DragEvent) => {
    e.preventDefault()
    const iso = e.target instanceof HTMLElement
      ? e.target.closest("[data-day]")?.getAttribute("data-day")
      : null
    if (!iso) return
    handleDropOnDay(new Date(iso))
  }

  const openEdit = (scheduled: ScheduledPost) => {
    setEditing(scheduled)
    setEditText(scheduled.post?.text ?? "")
  }

  const handleSaveEdit = async () => {
    if (!editing) return
    const text = editText.trim()
    if (!text) {
      toast.error("Post text can't be empty")
      return
    }
    if (text.length > THREADS_LIMITS.MAX_TEXT_LENGTH) {
      toast.error(`Max ${THREADS_LIMITS.MAX_TEXT_LENGTH} characters (Threads limit)`)
      return
    }
    setSavingEdit(true)
    try {
      await updatePost(editing.postId, { text })
      setPosts((prev) =>
        prev.map((p) =>
          p.id === editing.id ? { ...p, post: { ...p.post, text } } : p,
        ),
      )
      setEditing(null)
      toast.success("Post text updated")
    } catch {
      toast.error("Failed to update post")
    } finally {
      setSavingEdit(false)
    }
  }

  const selectedDatePosts = useMemo(
    () =>
      filteredPosts.filter((post) => {
        if (!date || !post.scheduledAt) return false
        const postDate = new Date(post.scheduledAt)
        return postDate.toDateString() === date.toDateString()
      }),
    [filteredPosts, date],
  )

  // Minggu yang berisi tanggal terpilih (Senin–Minggu) untuk Week view
  const weekDays = useMemo(() => {
    const anchor = date ?? new Date()
    const dayOfWeek = anchor.getDay() // 0 = Minggu
    const diffToMonday = (dayOfWeek + 6) % 7
    const monday = new Date(anchor)
    monday.setDate(anchor.getDate() - diffToMonday)
    return Array.from({ length: 7 }).map((_, i) => {
      const day = new Date(monday)
      day.setDate(monday.getDate() + i)
      return {
        day,
        iso: day.toDateString(),
        label: `${day.toLocaleDateString("id-ID", { weekday: "short" })} ${day.getDate()} ${day.toLocaleDateString("id-ID", { month: "short" })}`,
      }
    })
  }, [date])

  // ── Elemen kalender (desktop) + agenda (mobile) ──
  const calendarEl = (
    <div onDragOver={(e) => e.preventDefault()} onDrop={onDropOnCalendar}>
      <Calendar
        mode="single"
        selected={date}
        onSelect={setDate}
        month={visibleMonth}
        onMonthChange={setVisibleMonth}
        captionLayout="label"
        startMonth={navBounds.startMonth}
        endMonth={navBounds.endMonth}
        dayBadge={dayBadge}
        formatters={{
          formatCaption: (month) =>
            month.toLocaleDateString("id-ID", { month: "long", year: "numeric" }),
        }}
        labels={{
          labelDayButton: (day, modifiers) => {
            const n = postsByDate.get(day.toDateString())?.length ?? 0
            const base = day.toLocaleDateString("id-ID", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })
            let label = n > 0 ? `${base} — ${n} post terjadwal` : base
            if (modifiers.today) label = `Hari ini, ${label}`
            if (modifiers.selected) label = `${label}, dipilih`
            return label
          },
        }}
        className="rounded-md"
      />

      {/* Week view: agenda 7 hari (minggu yang berisi tanggal terpilih) */}
      {view === "week" && (
        <div className="mt-4 space-y-2 border-t border-surface-200 pt-3 dark:border-surface-800">
          {weekDays.map(({ label, iso, day }) => {
            const dayPosts = postsByDate.get(iso) ?? []
            return (
              <div key={iso} className="flex items-start gap-2">
                <button
                  type="button"
                  onClick={() => setDate(day)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropOnDay(day)}
                  className={`w-24 shrink-0 rounded-md px-2 py-1 text-left text-xs font-medium transition-colors ${
                    date?.toDateString() === day.toDateString()
                      ? "bg-primary-50 text-primary-700 dark:bg-primary-950 dark:text-primary-300"
                      : "text-surface-500 hover:bg-surface-100 dark:hover:bg-surface-800"
                  }`}
                >
                  {label}
                </button>
                <div className="flex-1">
                  {dayPosts.length === 0 ? (
                    <p className="py-1 text-xs text-surface-400">Tidak ada post</p>
                  ) : (
                    dayPosts.map((p) => (
                      <p key={p.id} className="truncate py-0.5 text-xs text-surface-600 dark:text-surface-300">
                        {formatTime(p.scheduledAt ?? "")} · {truncate(p.post.text, 60)}
                      </p>
                    ))
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Legend status */}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-surface-200 pt-3 text-[11px] text-surface-500 dark:border-surface-800">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-500" /> Scheduled
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-surface-400" /> Processing
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-green-500" /> Published
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-red-500" /> Failed
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-surface-500" /> Cancelled
        </span>
      </div>
    </div>
  )

  // Agenda 7 hari untuk mobile (< lg)
  const agendaEl = (
    <div className="space-y-3">
      {weekDays.map(({ label, iso, day }) => {
        const dayPosts = postsByDate.get(iso) ?? []
        return (
          <div key={iso}>
            <button
              type="button"
              onClick={() => setDate(day)}
              className="text-xs font-semibold text-surface-500 hover:text-primary-600 dark:text-surface-400"
            >
              {label}
            </button>
            {dayPosts.length === 0 ? (
              <p className="mt-0.5 text-xs text-surface-400">Tidak ada post</p>
            ) : (
              <div className="mt-1 space-y-1">
                {dayPosts.map((p) => (
                  <p key={p.id} className="truncate text-xs text-surface-600 dark:text-surface-300">
                    {formatTime(p.scheduledAt ?? "")} · {truncate(p.post.text, 60)}
                  </p>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Calendar */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <CalendarDays className="h-4 w-4" />
              Kalender Jadwal
            </CardTitle>
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" onClick={goToToday} className="h-8 gap-1">
                <Clock className="h-3.5 w-3.5" />
                Hari ini
              </Button>
              <div className="flex rounded-lg border border-surface-200 p-0.5 dark:border-surface-800">
                {(["month", "week"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setView(v)}
                    aria-pressed={view === v}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      view === v
                        ? "bg-primary-600 text-white"
                        : "text-surface-500 hover:text-surface-900 dark:hover:text-surface-50"
                    }`}
                  >
                    {v === "month" ? "Bulan" : "Minggu"}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* Mobile: agenda (default) / kalender via toggle */}
          <div className="lg:hidden">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-medium">{mobileCalOpen ? "Kalender" : "Agenda"}</p>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => setMobileCalOpen((v) => !v)}
              >
                {mobileCalOpen ? "Tampilkan agenda" : "Tampilkan kalender"}
              </Button>
            </div>
            {mobileCalOpen ? calendarEl : agendaEl}
          </div>
          {/* Desktop: kalender penuh */}
          <div className="hidden lg:block">{calendarEl}</div>
        </CardContent>
      </Card>

      {/* Selected date posts */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm font-medium">
              {date ? formatDate(date) : "Pilih tanggal"}
            </CardTitle>
            <span className="text-xs text-surface-400" title="Zona waktu tampilan">
              {tz}
            </span>
          </div>
          {/* Filter status */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {["ALL", "PENDING", "PROCESSING", "COMPLETED", "FAILED", "CANCELLED"].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                aria-pressed={statusFilter === s}
                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  statusFilter === s
                    ? "border-primary-500 bg-primary-500/10 text-primary-700 dark:text-primary-300"
                    : "border-surface-200 text-surface-500 hover:border-surface-300 dark:border-surface-800"
                }`}
              >
                {s === "ALL" ? "Semua" : STATUS_LABEL[s] ?? s}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          <ScrollArea className="h-[400px]">
            {dataLoading ? (
              <div className="space-y-3 py-2">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-24 w-full rounded-lg" />
                ))}
              </div>
            ) : selectedDatePosts.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-12 text-center">
                <CalendarDays className="h-8 w-8 text-surface-300 dark:text-surface-600" />
                <p className="text-sm text-surface-500">
                  Tidak ada post terjadwal di tanggal ini
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-1 gap-1.5"
                  onClick={() => date && handleCreatePostAt(date)}
                >
                  <Plus className="h-4 w-4" />
                  Buat post di tanggal ini
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {selectedDatePosts.map((post) => (
                  <div
                    key={post.id}
                    draggable={post.status === "PENDING"}
                    onDragStart={() => setDraggingId(post.id)}
                    onDragEnd={() => setDraggingId(null)}
                    className={`rounded-lg border border-surface-200 p-4 dark:border-surface-800 ${
                      draggingId === post.id ? "opacity-50" : ""
                    } ${post.status === "PENDING" ? "cursor-grab active:cursor-grabbing" : ""}`}
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Badge variant={STATUS_BADGE_VARIANT[post.status] ?? "default"}>
                          {STATUS_LABEL[post.status] ?? post.status}
                        </Badge>
                        {post.post?.automationId && (
                          <Badge variant="outline" className="border-primary-500/40 text-primary-600 dark:text-primary-300">
                            Auto
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {post.status === "PENDING" && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-9 gap-1 px-2 text-xs"
                              onClick={() => openEdit(post)}
                              title="Edit teks"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-9 gap-1 px-2 text-xs"
                              onClick={() => openReschedule(post)}
                              title="Pindahkan jadwal"
                            >
                              <CalendarPlus className="h-3.5 w-3.5" />
                              Jadwal
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-9 gap-1 px-2 text-xs"
                              onClick={() => handlePublishNow(post)}
                              disabled={publishingId === post.id}
                              title="Publish sekarang"
                            >
                              <Send className="h-3.5 w-3.5" />
                              {publishingId === post.id ? "…" : "Publish"}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-9 px-2 text-surface-400 hover:text-destructive"
                              onClick={() => handleCancel(post)}
                              aria-label="Batalkan post"
                              title="Batalkan post"
                            >
                              <XCircle className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                        {post.status === "FAILED" && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-9 gap-1 px-2 text-xs"
                              onClick={() => handlePublishNow(post)}
                              disabled={publishingId === post.id}
                              title="Coba publish lagi sekarang"
                            >
                              <RefreshCw className={`h-3.5 w-3.5 ${publishingId === post.id ? "animate-spin" : ""}`} />
                              {publishingId === post.id ? "…" : "Coba lagi"}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-9 px-2 text-surface-400 hover:text-destructive"
                              onClick={() => handleCancel(post)}
                              aria-label="Batalkan post"
                              title="Batalkan post"
                            >
                              <XCircle className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                        {post.scheduledAt && (
                          <span className="text-xs text-surface-400">
                            {formatTime(post.scheduledAt)}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-sm leading-relaxed text-surface-900 dark:text-surface-100">
                      {truncate(post.post.text, 150)}
                    </p>
                    {post.status === "FAILED" && post.post.errorMessage && (
                      <p
                        className="mt-1 text-xs text-destructive/90"
                        title={post.post.errorMessage}
                      >
                        Gagal: {truncate(post.post.errorMessage, 90)}
                      </p>
                    )}
                    {/* Thumbnail media (jika ada) */}
                    {post.post.media && post.post.media.length > 0 && (
                      <div className="mt-2">
                        {post.post.media[0].mimeType?.startsWith("video") ? (
                          <div className="flex h-16 w-16 items-center justify-center rounded-md bg-surface-100 text-surface-400 dark:bg-surface-800">
                            <Film className="h-6 w-6" />
                          </div>
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={post.post.media[0].thumbnailUrl ?? post.post.media[0].url}
                            alt=""
                            className="h-16 w-16 rounded-md object-cover"
                          />
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        </CardContent>
      </Card>

      {/* Edit post text dialog (post AI bisa disesuaikan sebelum terbit) */}
      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit post text</DialogTitle>
            <DialogDescription>
              Sesuaikan teks sebelum terbit (maks 500 karakter).
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={5}
            maxLength={THREADS_LIMITS.MAX_TEXT_LENGTH}
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            placeholder="Tulis teks post…"
            className="text-sm"
          />
          <p className="text-right text-xs text-surface-400">{editText.length}/500</p>
          <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setEditing(null)} disabled={savingEdit}>
              Cancel
            </Button>
            <Button onClick={handleSaveEdit} disabled={savingEdit} className="gap-2">
              {savingEdit && <Pencil className="h-4 w-4 animate-pulse" />}
              Save changes
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Konfirmasi cancel (dialog in-app, bukan window.confirm) */}
      <Dialog open={!!cancelling} onOpenChange={(open) => !open && setCancelling(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Batalkan post?</DialogTitle>
            <DialogDescription>
              {cancelling?.post?.automationId
                ? "Post AI ini akan pindah ke Draft. Slot ini TIDAK akan diisi ulang oleh auto-post."
                : "Post akan dipindahkan kembali ke Draft."}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setCancelling(null)} disabled={cancellingLoading}>
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={confirmCancel}
              disabled={cancellingLoading}
              className="gap-2"
            >
              {cancellingLoading && <XCircle className="h-4 w-4 animate-pulse" />}
              Ya, batalkan
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Reschedule dialog */}
      <Dialog open={!!rescheduling} onOpenChange={(open) => !open && setRescheduling(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Pindahkan jadwal</DialogTitle>
            <DialogDescription>
              Atur tanggal &amp; jam baru untuk post ini (harus di masa depan).
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-sm text-surface-700 dark:text-surface-300">Tanggal</label>
              <Input
                type="date"
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm text-surface-700 dark:text-surface-300">Jam</label>
              <Input
                type="time"
                value={rescheduleTime}
                onChange={(e) => setRescheduleTime(e.target.value)}
              />
            </div>
          </div>
          {/* Saran jam optimal (best-effort komunitas, bukan jaminan Meta) */}
          <div className="space-y-1">
            <label className="text-sm text-surface-700 dark:text-surface-300">
              Saran jam (best-effort)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {["07:30", "12:00", "19:30"].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setRescheduleTime(t)}
                  className={`rounded-md border px-2 py-1 text-xs transition-colors ${
                    rescheduleTime === t
                      ? "border-primary-500 bg-primary-500/10 text-primary-600 dark:text-primary-300"
                      : "border-surface-200 text-surface-500 hover:border-surface-300 dark:border-surface-800"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-surface-400">
              Pola umum audiens Indonesia — bukan jaminan Meta.
            </p>
          </div>
          <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setRescheduling(null)} disabled={reschedulingLoading}>
              Batal
            </Button>
            <Button onClick={confirmReschedule} disabled={reschedulingLoading} className="gap-2">
              {reschedulingLoading && <CalendarPlus className="h-4 w-4 animate-pulse" />}
              Simpan jadwal
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
