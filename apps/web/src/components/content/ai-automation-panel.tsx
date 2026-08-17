"use client"

import { useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { Persona, AutomationConfig } from "@/types"
import { CalendarClock, Info, Loader2, Save, Ban } from "lucide-react"
import { toast } from "sonner"
import {
  fetchAutomation,
  upsertAutomation,
  fetchSchedule,
  fetchPersonaImageStock,
} from "@/lib/api-client"

interface AiAutomationPanelProps {
  accountId?: string
  personas: Persona[]
  selectedPersonaId: string | null
}

const commonSlots = ["07:30", "08:00", "12:00", "19:00", "19:30", "20:00", "21:00"]

export function AiAutomationPanel({
  accountId,
  personas,
  selectedPersonaId,
}: AiAutomationPanelProps) {
  const [config, setConfig] = useState<AutomationConfig | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [postsPerDay, setPostsPerDay] = useState(1)
  const [ctaRate, setCtaRate] = useState(20)
  const [bioRate, setBioRate] = useState(20)
  const [withImages, setWithImages] = useState(false)
  const [imageStock, setImageStock] = useState<{
    total: number
    locked: number
    available: number
  } | null>(null)
  const [times, setTimes] = useState<string[]>([])
  const [timezone, setTimezone] = useState("Asia/Jakarta")
  const [customTime, setCustomTime] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [disabling, setDisabling] = useState(false)
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false)

  // Stok gambar folder persona (use-once) — fetch saat persona automation & withImages siap
  useEffect(() => {
    const personaId = config?.personaId
    if (!withImages || !personaId) return
    let cancelled = false
    fetchPersonaImageStock(personaId)
      .then((stock) => {
        if (!cancelled) setImageStock(stock)
      })
      .catch(() => {
        if (!cancelled) setImageStock(null)
      })
    return () => {
      cancelled = true
    }
  }, [withImages, config?.personaId])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      if (!accountId) return
      setLoading(true)
      try {
        const data = await fetchAutomation(accountId)
        if (!cancelled) {
          setConfig(data)
          setEnabled(data.enabled)
          setPostsPerDay(Math.min(Math.max(data.postsPerDay || 1, 1), 5))
          setCtaRate(data.ctaRate ?? 20)
          setBioRate(data.bioRate ?? 20)
          setWithImages(data.withImages ?? false)
          setTimes(data.preferredTimes?.length ? data.preferredTimes : data.defaults?.slots ?? [])
          setTimezone(data.timezone || "Asia/Jakarta")
        }
      } catch {
        if (!cancelled) setError("Failed to load automation config")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [accountId])

  const activePersona = personas.find((p) => p.isActive) ?? personas[0] ?? null
  const personaForSave = selectedPersonaId ?? activePersona?.id ?? null

  const toggleTime = (slot: string) => {
    setTimes((prev) =>
      prev.includes(slot) ? prev.filter((t) => t !== slot) : [...prev, slot].sort(),
    )
  }

  const addCustomTime = () => {
    const value = customTime.trim()
    if (!value) return
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
      setError("Use HH:mm format, e.g. 09:15")
      return
    }
    setError(null)
    setTimes((prev) => (prev.includes(value) ? prev : [...prev, value].sort()))
    setCustomTime("")
  }

  const handleSave = async () => {
    if (!accountId) {
      setError("Select an account first")
      return
    }
    if (enabled && !personaForSave) {
      setError("Create & save a persona first, then enable automation")
      return
    }
    if (postsPerDay < 1 || postsPerDay > 5) {
      setError("Posts per day must be between 1 and 5")
      return
    }
    setSaving(true)
    setError(null)
    try {
      const saved = await upsertAutomation({
        accountId,
        enabled,
        postsPerDay,
        ctaRate,
        bioRate,
        withImages,
        preferredTimes: times.length ? times : undefined,
        timezone,
        personaId: personaForSave ?? undefined,
      })
      setConfig(saved)
      setEnabled(saved.enabled)
      if (saved.enabled) {
        toast.success(
          `Automation enabled — menyiapkan ${Math.min(postsPerDay * 3, 10)} post AI untuk Calendar…`,
        )
        void pollForAutoPosts(accountId)
      } else {
        toast.success("Automation settings saved")
      }
    } catch {
      toast.error("Failed to save automation settings")
      setError("Failed to save automation settings")
    } finally {
      setSaving(false)
    }
  }

  /** Disable langsung (dari dialog konfirmasi): bulk-cancel post AI pending di server. */
  const handleDisable = async () => {
    if (!accountId) return
    setDisabling(true)
    setError(null)
    try {
      const saved = await upsertAutomation({ accountId, enabled: false })
      setConfig(saved)
      setEnabled(false)
      setConfirmCancelOpen(false)
      toast.success("Automation disabled — post AI yang belum terbit di-cancel (pindah ke Draft)")
    } catch {
      toast.error("Failed to disable automation")
      setError("Failed to disable automation")
    } finally {
      setDisabling(false)
    }
  }

  /** Setelah enable: poll schedule singkat, lalu toast konfirmasi post AI masuk Calendar. */
  const pollForAutoPosts = async (accountId: string) => {
    const start = new Date()
    const end = new Date()
    end.setMonth(end.getMonth() + 1)
    const startKey = start.toISOString().split("T")[0]
    const endKey = end.toISOString().split("T")[0]
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r, 5000))
      try {
        const data = await fetchSchedule(accountId, startKey, endKey, "PENDING")
        const auto = (Array.isArray(data) ? data : []).filter(
          (s) => (s as { post?: { automationId?: string | null } }).post?.automationId,
        )
        if (auto.length > 0) {
          toast.success(`${auto.length} post AI masuk Calendar — cek tab Calendar (bisa di-edit/di-cancel)`)
          return
        }
      } catch {
        // polling transient — coba lagi
      }
    }
    toast.info("Post AI sedang dibuat — buka tab Calendar beberapa saat lagi")
  }

  const noPersona = personas.length === 0

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-primary-600">
            <CalendarClock className="h-4 w-4 text-white" />
          </div>
          <div>
            <CardTitle className="text-sm font-medium">
              Daily Auto-Post
            </CardTitle>
            <CardDescription>
              Schedule text-only posts from your persona
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {noPersona && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
            Belum ada persona — buat dan simpan persona dulu di form atas untuk mengaktifkan auto-post.
          </p>
        )}

        <div className="flex items-center justify-between">
          <div>
            <Label className="text-sm text-surface-700 dark:text-surface-300">
              Enable daily auto-post
            </Label>
            <p className="text-xs text-surface-500">
              {enabled && config?.nextRunAt
                ? `Next run: ${new Date(config.nextRunAt).toLocaleString()}`
                : "Post AI untuk 3 hari ke depan dibuat otomatis & tampil di Calendar"}
            </p>
            {activePersona && activePersona.links?.length > 0 && (
              <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                CTA auto-reply aktif ({activePersona.links.length} link) — link di-reply 23–43 menit
                setelah publish, tidak masuk post utama.
              </p>
            )}
          </div>
          <Switch
            checked={enabled}
            disabled={noPersona}
            onCheckedChange={(v) => {
              if (v) {
                setEnabled(true)
              } else {
                setConfirmCancelOpen(true)
              }
            }}
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-sm text-surface-700 dark:text-surface-300">
            Posts per day
          </Label>
          <Select
            value={String(postsPerDay)}
            onValueChange={(v) => setPostsPerDay(Number(v))}
            disabled={!enabled}
          >
            <SelectTrigger className="w-32">
              <SelectValue placeholder="Pilih" />
            </SelectTrigger>
            <SelectContent>
              {[1, 2, 3, 4, 5].map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n} {n === 1 ? "post" : "posts"}/hari
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-surface-500">
            Rekomendasi 1–5 post/hari (Meta cap 250/hari).
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-sm text-surface-700 dark:text-surface-300">
              Sertakan gambar
            </Label>
            <Switch
              checked={withImages}
              onCheckedChange={setWithImages}
              disabled={!enabled || postsPerDay < 2}
              aria-label="Sertakan gambar dari folder persona di sebagian post"
            />
          </div>
          <p className="text-xs text-surface-500">
            {postsPerDay < 2
              ? "Text-only — butuh minimal 2 post/hari utk menyertakan gambar."
              : `Rasio otomatis: ${Math.floor(postsPerDay / 2)} gambar + ${
                  postsPerDay - Math.floor(postsPerDay / 2)
                } text per hari (posisi slot gambar bergeser tiap tanggal).`}
          </p>
          {withImages && imageStock && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  imageStock.available === 0
                    ? "secondary"
                    : imageStock.available <= 2
                      ? "outline"
                      : "default"
                }
                className={
                  imageStock.available === 0
                    ? "bg-surface-200 text-surface-600 dark:bg-surface-800 dark:text-surface-400"
                    : imageStock.available <= 2
                      ? "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
                      : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                }
              >
                {imageStock.available === 0
                  ? "Stok habis — slot text-only"
                  : `${imageStock.available} gambar tersedia`}
              </Badge>
              <span className="text-xs text-surface-500">
                dari {imageStock.total} · dipakai sekali lalu tidak lagi
                (anti-duplikasi) ·{" "}
                <a href="/media" className="underline">
                  tambah gambar
                </a>
              </span>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <Label className="text-sm text-surface-700 dark:text-surface-300">
            CTA link (afiliasi)
          </Label>
          <Select
            value={String(ctaRate)}
            onValueChange={(v) => setCtaRate(Number(v))}
            disabled={!enabled}
          >
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Pilih" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="0">Off — semua post organik</SelectItem>
              <SelectItem value="20">Jarang — ±2 dari 10 post</SelectItem>
              <SelectItem value="50">Sering — ±5 dari 10 post</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-surface-500">
            Link dikirim sbg reply terpisah tanpa hashtag (Threads tidak punya sistem hashtag —
            community/topic reply selalu kosong). Rate dibatasi utk hindari pola spam Meta (disarankan 20%).
          </p>
        </div>

        <div className="space-y-1.5">
          <Label className="text-sm text-surface-700 dark:text-surface-300">
            CTA link di bio
          </Label>
          <Select
            value={String(bioRate)}
            onValueChange={(v) => setBioRate(Number(v))}
            disabled={!enabled}
          >
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Pilih" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="0">Off — semua post organik</SelectItem>
              <SelectItem value="20">Jarang — ±2 dari 10 post</SelectItem>
              <SelectItem value="50">Sering — ±5 dari 10 post</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-surface-500">
            Post menyebut &quot;gas kepoin di bio&quot; secara natural tanpa link — traffic ke
            link profile Anda (perlu link bio type &quot;Bio&quot; di persona).
          </p>
        </div>

        <div className="space-y-1.5">
          <Label className="text-sm text-surface-700 dark:text-surface-300">
            Preferred times ({times.length})
          </Label>
          <div className="flex flex-wrap gap-1.5">
            {commonSlots.map((slot) => {
              const active = times.includes(slot)
              return (
                <button
                  key={slot}
                  type="button"
                  disabled={!enabled}
                  onClick={() => toggleTime(slot)}
                  className={`rounded-md border px-2 py-1 text-xs transition-colors ${
                    active
                      ? "border-primary-500 bg-primary-500/10 text-primary-600 dark:text-primary-300"
                      : "border-surface-200 text-surface-500 hover:border-surface-300 dark:border-surface-800 dark:text-surface-400"
                  } disabled:opacity-40`}
                >
                  {slot}
                </button>
              )
            })}
            {times
              .filter((t) => !commonSlots.includes(t))
              .map((t) => (
                <Badge
                  key={t}
                  variant="outline"
                  className="cursor-pointer border-primary-500/50 text-primary-600 dark:text-primary-300"
                  onClick={() => toggleTime(t)}
                >
                  {t} ✕
                </Badge>
              ))}
          </div>
          <div className="flex gap-2">
            <Input
              placeholder="Custom HH:mm (e.g. 09:15)"
              value={customTime}
              onChange={(e) => setCustomTime(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  addCustomTime()
                }
              }}
              disabled={!enabled}
              className="h-8 text-xs"
            />
            <Button variant="outline" size="sm" onClick={addCustomTime} disabled={!enabled}>
              Add
            </Button>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-sm text-surface-700 dark:text-surface-300">
            Timezone
          </Label>
          <Input
            placeholder="e.g. Asia/Jakarta, America/New_York"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            disabled={!enabled}
          />
        </div>

        {/* Geo disclaimer — jujur, bukan jaminan */}
        <div className="flex items-start gap-2 rounded-lg border border-surface-200 bg-surface-50 p-3 dark:border-surface-800 dark:bg-surface-900/40">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-surface-400" />
          <div className="space-y-1">
            <p className="text-xs font-medium text-surface-600 dark:text-surface-300">
              Tentang jangkauan region
            </p>
            <p className="text-xs leading-relaxed text-surface-500 dark:text-surface-400">
              Threads tidak expose country targeting organik seperti Ads. Akun yang dibuat dari
              device/IP/region target + konten berbahasa lokal membantu distribusi ke network
              tersebut, tapi ini best-effort komunitas — bukan jaminan Meta. {config?.defaults?.note ?? ""}
            </p>
            <p className="text-xs leading-relaxed text-surface-500 dark:text-surface-400">
              Post AI yang di-cancel di Calendar tidak akan diisi ulang otomatis. Untuk berhenti
              total, gunakan tombol <span className="font-medium">Cancel automation</span>.
            </p>
          </div>
        </div>

        {error && <p className="text-xs font-medium text-red-500">{error}</p>}

        {enabled && (
          <Button
            onClick={() => setConfirmCancelOpen(true)}
            disabled={loading}
            variant="outline"
            className="w-full gap-2 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive dark:text-destructive"
          >
            <Ban className="h-4 w-4" />
            Cancel automation
          </Button>
        )}

        <Button
          onClick={handleSave}
          disabled={saving || loading || noPersona}
          className="w-full gap-2"
          variant="outline"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save automation settings
        </Button>

        {/* Konfirmasi disable — aksi berdampak (bulk-cancel post AI pending) */}
        <Dialog open={confirmCancelOpen} onOpenChange={setConfirmCancelOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Cancel automation?</DialogTitle>
              <DialogDescription>
                Automation akan dimatikan dan semua post AI yang belum terbit akan dibatalkan
                (pindah ke Draft). Post yang sudah terbit tidak terpengaruh.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => setConfirmCancelOpen(false)} disabled={disabling}>
                Keep automation
              </Button>
              <Button
                variant="destructive"
                onClick={handleDisable}
                disabled={disabling}
                className="gap-2"
              >
                {disabling ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />}
                Cancel & disable
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}
