"use client"

import { useEffect, useState, useRef, type ReactNode } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { Persona, PersonaType, PersonaDraft, CtaLink, TrendingStatus } from "@/types"
import { Sparkles, Loader2, Wand2, ChevronRight, Save, UserRound, Link2, Trash2, Plus, ChevronDown, Flame, RefreshCw, ExternalLink, Copy, TrendingUp } from "lucide-react"
import { fetchPersonas, savePersona, generatePersonaDrafts, getTrending, refreshTrending, humanizeDraft, deletePersona } from "@/lib/api-client"
import { toast } from "sonner"
import { useActiveAccount } from "@/hooks/use-active-account"
import { AiAutomationPanel } from "./ai-automation-panel"
import { AiReferencePanel } from "./ai-reference-panel"

interface AiPersonaFormProps {
  onUseDraft: (text: string) => void
}

const personaTypeOptions: { value: PersonaType; label: string }[] = [
  { value: "founder", label: "Founder" },
  { value: "company", label: "Company" },
  { value: "influencer", label: "Influencer" },
  { value: "reviewer", label: "Reviewer" },
  { value: "other", label: "Other" },
]

const languageOptions = [
  { value: "id", label: "Indonesia" },
  { value: "en", label: "English" },
]

// Kurasi taksonomi goals (sinkron dengan PERSONA_GOALS di BE)
const goalOptions: { key: string; label: string }[] = [
  { key: "brand-awareness", label: "Brand Awareness" },
  { key: "brand-recall", label: "Brand Recall" },
  { key: "engagement", label: "Engagement" },
  { key: "traffic", label: "Traffic / CTR" },
  { key: "lead-generation", label: "Lead Generation" },
  { key: "app-install", label: "App Install" },
  { key: "sales-conversion", label: "Sales / Conversion" },
  { key: "trust-social-proof", label: "Trust & Social Proof" },
  { key: "ugc-generation", label: "UGC Generation" },
  { key: "community-growth", label: "Community Growth" },
  { key: "product-education", label: "Product Education" },
  { key: "product-launch", label: "Product Launch" },
  { key: "retargeting", label: "Retargeting Support" },
  { key: "seo-search-demand", label: "SEO & Search Demand" },
  { key: "other", label: "Other" },
]

const MAX_GOALS = 6
const MAX_LINKS = 10

const emptyForm = {
  displayName: "",
  personaType: "other" as PersonaType,
  niche: "",
  voiceStyle: "",
  bio: "",
  language: "id",
  audienceText: "",
  goals: [] as string[],
  links: [] as CtaLink[],
}

/** Section collapsible (progressive disclosure) — tanpa dependency baru. */
function CollapsibleSection({
  title,
  description,
  defaultOpen = false,
  children,
}: {
  title: string
  description?: string
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="rounded-xl border border-surface-200 dark:border-surface-800">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        aria-expanded={open}
      >
        <div>
          <p className="text-sm font-semibold text-surface-900 dark:text-surface-50">{title}</p>
          {description && <p className="text-xs text-surface-500">{description}</p>}
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-surface-400 transition-transform ${open ? "" : "-rotate-90"}`}
        />
      </button>
      {open && <div className="space-y-4 px-4 pb-4">{children}</div>}
    </div>
  )
}

export function AiPersonaForm({ onUseDraft }: AiPersonaFormProps) {
  const { activeAccount } = useActiveAccount()
  const [personas, setPersonas] = useState<Persona[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savingTrend, setSavingTrend] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [drafts, setDrafts] = useState<PersonaDraft[] | null>(null)
  const [humanizingIdx, setHumanizingIdx] = useState<number | null>(null)
  const [humanizedIdx, setHumanizedIdx] = useState<Set<number>>(new Set())
  const [topic, setTopic] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [trending, setTrending] = useState<TrendingStatus | null>(null)
  const [trendingPolling, setTrendingPolling] = useState(false)
  const [trendingOpen, setTrendingOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Persona | null>(null)
  const [deleting, setDeleting] = useState(false)
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null)

  const stopPolling = () => {
    if (pollTimer.current) {
      clearInterval(pollTimer.current)
      pollTimer.current = null
    }
    setTrendingPolling(false)
  }

  const loadTrending = async (): Promise<boolean> => {
    if (!selectedId) return true
    try {
      const status = await getTrending(selectedId)
      setTrending(status)
      return status.fresh
    } catch {
      return false
    }
  }

  const startPolling = () => {
    stopPolling()
    setTrendingPolling(true)
    let attempts = 0
    pollTimer.current = setInterval(async () => {
      attempts++
      const ok = await loadTrending()
      if (ok || attempts >= 10) stopPolling()
    }, 4000)
  }

  const handleRefreshTrending = async () => {
    if (!selectedId) return
    try {
      await refreshTrending(selectedId)
    } catch {
      // tetap coba polling — job mungkin sudah ter-enqueue oleh GET
    }
    startPolling()
  }

  const handleHumanize = async (idx: number, text: string) => {
    setHumanizingIdx(idx)
    try {
      const res = await humanizeDraft(text)
      setDrafts((prev) =>
        prev ? prev.map((d, i) => (i === idx ? { ...d, text: res.humanized } : d)) : prev,
      )
      setHumanizedIdx((prev) => new Set(prev).add(idx))
      toast.success("Draft di-humanize")
    } catch {
      toast.error("Gagal humanize draft — coba lagi")
    } finally {
      setHumanizingIdx(null)
    }
  }

  const handleCopyDraft = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success("Draft disalin ke clipboard")
    } catch {
      toast.error("Gagal menyalin — salin manual dari teks")
    }
  }

  const selectPersona = (p: Persona) => {
    setSelectedId(p.id)
    setForm({
      displayName: p.displayName,
      personaType: (p.personaType as PersonaType) || "other",
      niche: p.niche ?? "",
      voiceStyle: p.voiceStyle ?? "",
      bio: p.bio ?? "",
      language: p.language || "id",
      audienceText: formatAudience(p.targetAudience),
      goals: Array.isArray(p.goals) ? p.goals : [],
      links: Array.isArray(p.links) ? p.links : [],
    })
    setDrafts(null)
  }

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      try {
        const data = await fetchPersonas(activeAccount?.id)
        if (!cancelled) {
          const list = Array.isArray(data) ? data : []
          setPersonas(list)
          // Pilih persona aktif pertama (atau persona pertama akun aktif)
          const active = list.find((p) => p.isActive) ?? list[0]
          if (active) selectPersona(active)
        }
      } catch {
        if (!cancelled) setPersonas([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [activeAccount?.id])

  // Muat ulang list persona + pilih persona baru (dipakai hasil "Profil Threads")
  const handlePersonaCreated = (personaId: string) => {
    void (async () => {
      try {
        const data = await fetchPersonas(activeAccount?.id)
        setPersonas(Array.isArray(data) ? data : [])
        setSelectedId(personaId)
        const persona = (Array.isArray(data) ? data : []).find((p) => p.id === personaId)
        if (persona) {
          setForm({
            displayName: persona.displayName,
            personaType: (persona.personaType as PersonaType) || "other",
            niche: persona.niche ?? "",
            voiceStyle: persona.voiceStyle ?? "",
            bio: persona.bio ?? "",
            language: persona.language || "id",
            audienceText: formatAudience(persona.targetAudience),
            goals: Array.isArray(persona.goals) ? persona.goals : [],
            links: Array.isArray(persona.links) ? persona.links : [],
          })
        }
        setDrafts(null)
        setError(null)
      } catch {
        // list gagal dimuat ulang — biarkan; persona tetap tersimpan di BE
      }
    })()
  }

  // Muat status trending saat persona dipilih; polling bila basi/auto-enqueue
  useEffect(() => {
    if (!selectedId) return
    let cancelled = false
    ;(async () => {
      setTrending(null)
      setTrendingPolling(false)
      setTrendingOpen(false)
      const ok = await loadTrending()
      if (cancelled) return
      if (!ok) startPolling()
    })()
    return () => {
      cancelled = true
      if (pollTimer.current) {
        clearInterval(pollTimer.current)
        pollTimer.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId])

  const handleNew = () => {
    setSelectedId(null)
    setForm(emptyForm)
    setDrafts(null)
    setError(null)
  }

  const confirmDeletePersona = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deletePersona(deleteTarget.id)
      setPersonas((prev) => prev.filter((p) => p.id !== deleteTarget.id))
      if (selectedId === deleteTarget.id) handleNew()
      toast.success(`Persona "${deleteTarget.displayName}" dihapus`)
      setDeleteTarget(null)
    } catch (err) {
      // Tampilkan pesan dari BE (mis. 409 masih dipakai automation)
      const data = (err as { response?: { data?: { error?: { message?: string }; message?: string } } })
        ?.response?.data
      const msg = data?.error?.message || data?.message
      toast.error(msg || "Gagal menghapus persona")
    } finally {
      setDeleting(false)
    }
  }

  const toggleGoal = (key: string) => {
    setForm((prev) => ({
      ...prev,
      goals: prev.goals.includes(key)
        ? prev.goals.filter((g) => g !== key)
        : prev.goals.length >= MAX_GOALS
          ? prev.goals
          : [...prev.goals, key],
    }))
  }

  const addLink = () => {
    if (form.links.length >= MAX_LINKS) return
    setForm({ ...form, links: [...form.links, { title: "", url: "", type: "affiliate" }] })
  }

  const updateLink = (i: number, patch: Partial<CtaLink>) => {
    setForm({ ...form, links: form.links.map((l, idx) => (idx === i ? { ...l, ...patch } : l)) })
  }

  const removeLink = (i: number) => {
    setForm({ ...form, links: form.links.filter((_, idx) => idx !== i) })
  }

  const parseAudience = (): Record<string, unknown> | undefined => {
    const text = form.audienceText.trim()
    if (!text) return undefined
    // Format bebas: "geo: Indonesia, interests: AI, startup, timezone: Asia/Jakarta"
    const out: Record<string, unknown> = {}
    const parts = text.split(",").map((s) => s.trim()).filter(Boolean)
    const interests: string[] = []
    for (const part of parts) {
      const [key, ...rest] = part.split(":")
      const value = rest.join(":").trim()
      if (key.toLowerCase() === "geo") out.geo = value
      else if (key.toLowerCase() === "timezone") out.timezone = value
      else if (key.toLowerCase() === "interests") {
        interests.push(...value.split(/[;/,]/).map((s) => s.trim()).filter(Boolean))
      } else {
        out[key.trim().toLowerCase()] = value
      }
    }
    if (interests.length > 0) out.interests = interests
    return Object.keys(out).length > 0 ? out : undefined
  }

  const handleSave = async () => {
    if (!form.displayName.trim()) {
      setError("Display name is required")
      return
    }
    setSaving(true)
    setError(null)
    try {
      const saved = await savePersona({
        id: selectedId ?? undefined,
        displayName: form.displayName.trim(),
        personaType: form.personaType,
        niche: form.niche.trim() || undefined,
        voiceStyle: form.voiceStyle.trim() || undefined,
        bio: form.bio.trim() || undefined,
        language: form.language,
        targetAudience: parseAudience(),
        accountId: activeAccount?.id,
        goals: form.goals,
        links: form.links.filter(
          (l) => l.title.trim() && (l.type === "bio" || (l.url ?? "").trim()),
        ),
      })
      const data = await fetchPersonas(activeAccount?.id)
      setPersonas(Array.isArray(data) ? data : [])
      selectPersona(saved)
      // Save memicu enqueue refresh trending di BE — mulai polling status
      startPolling()
    } catch {
      setError("Failed to save persona")
    } finally {
      setSaving(false)
    }
  }

  /** Hapus trend format aktif (PATCH trendNote: null → clear field). */
  const handleClearTrend = async () => {
    if (!selectedId) return
    setSavingTrend(true)
    setError(null)
    try {
      await savePersona({
        id: selectedId,
        displayName: selectedPersona?.displayName ?? "Persona",
        accountId: activeAccount?.id,
        trendNote: null,
      })
      const data = await fetchPersonas(activeAccount?.id)
      setPersonas(Array.isArray(data) ? data : [])
    } catch {
      setError("Gagal menghapus trend")
    } finally {
      setSavingTrend(false)
    }
  }

  const handleGenerate = async () => {
    if (!selectedId) {
      setError("Save a persona first")
      return
    }
    setGenerating(true)
    setDrafts(null)
    setError(null)
    try {
      const result = await generatePersonaDrafts({
        personaId: selectedId,
        count: 3,
        topic: topic.trim() || undefined,
      })
      setDrafts(Array.isArray(result.drafts) ? result.drafts : [])
    } catch {
      setError("Failed to generate drafts")
      setDrafts([])
    } finally {
      setGenerating(false)
    }
  }

  const selectedPersona = personas.find((p) => p.id === selectedId) ?? null

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-purple-500 to-primary-600">
              <UserRound className="h-4 w-4 text-white" />
            </div>
            <div>
              <CardTitle className="text-sm font-medium">
                AI Persona
              </CardTitle>
              <CardDescription>
                Define your brand voice, then generate on-brand drafts
              </CardDescription>
            </div>
          </div>
        </CardHeader>
      </Card>

      {loading && (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      )}

      {!loading && (
        <>
          {/* 1. Persona — form */}
          <CollapsibleSection
            title="Persona"
            description="Identitas, niche, voice, audience, goals & CTA links"
          >
            <div className="flex items-end gap-2">
              <div className="flex-1 space-y-1.5">
                <Label className="text-sm text-surface-700 dark:text-surface-300">
                  Saved personas
                </Label>
                <Select
                  value={selectedId ?? undefined}
                  onValueChange={(v) => {
                    const p = personas.find((x) => x.id === v)
                    if (p) selectPersona(p)
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select a persona…" />
                  </SelectTrigger>
                  <SelectContent>
                    {personas.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.learningNotes?.startsWith("⚠️") ? "⚠️ " : ""}
                        {p.displayName}
                        {p.isActive ? " (active)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button variant="outline" size="sm" onClick={handleNew}>
                + New
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 px-0 text-surface-400 hover:text-destructive"
                disabled={!selectedPersona}
                onClick={() => selectedPersona && setDeleteTarget(selectedPersona)}
                aria-label="Hapus persona"
                title="Hapus persona"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>

            {selectedPersona?.learningNotes?.startsWith("⚠️") && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-300/60 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                <Badge variant="outline" className="shrink-0 border-amber-400/50 text-amber-700 dark:text-amber-400">
                  Analisis tidak lengkap
                </Badge>
                <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                  Persona ini dibuat dari profil publik tapi analisis AI gagal diproses — niche, voice,
                  dan insight belum terisi. Edit manual atau buat ulang dari URL profil yang sama.
                </p>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-sm text-surface-700 dark:text-surface-300">
                  Display name *
                </Label>
                <Input
                  placeholder="e.g. Irfan — AI Founder"
                  value={form.displayName}
                  onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-sm text-surface-700 dark:text-surface-300">
                  Persona type
                </Label>
                <Select
                  value={form.personaType}
                  onValueChange={(v) => setForm({ ...form, personaType: v as PersonaType })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {personaTypeOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-sm text-surface-700 dark:text-surface-300">
                  Niche
                </Label>
                <Input
                  placeholder="e.g. AI tools for SMB"
                  value={form.niche}
                  onChange={(e) => setForm({ ...form, niche: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-sm text-surface-700 dark:text-surface-300">
                  Voice style
                </Label>
                <Input
                  placeholder="e.g. casual, witty, educational"
                  value={form.voiceStyle}
                  onChange={(e) => setForm({ ...form, voiceStyle: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-sm text-surface-700 dark:text-surface-300">
                Bio
              </Label>
              <Textarea
                rows={2}
                placeholder="Short bio that shapes the persona"
                value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-sm text-surface-700 dark:text-surface-300">
                  Language
                </Label>
                <Select
                  value={form.language}
                  onValueChange={(v) => setForm({ ...form, language: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {languageOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-sm text-surface-700 dark:text-surface-300">
                  Target audience
                </Label>
                <Input
                  placeholder="geo: Indonesia, interests: AI, startup, timezone: Asia/Jakarta"
                  value={form.audienceText}
                  onChange={(e) => setForm({ ...form, audienceText: e.target.value })}
                />
              </div>
            </div>

            {/* Goals — tujuan automation (menentukan sudut konten) */}
            <div className="space-y-1.5">
              <Label className="text-sm text-surface-700 dark:text-surface-300">
                Goals ({form.goals.length}/{MAX_GOALS})
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {goalOptions.map((g) => {
                  const active = form.goals.includes(g.key)
                  return (
                    <button
                      key={g.key}
                      type="button"
                      onClick={() => toggleGoal(g.key)}
                      className={`rounded-md border px-2 py-1 text-xs transition-colors ${
                        active
                          ? "border-primary-500 bg-primary-500/10 text-primary-600 dark:text-primary-300"
                          : "border-surface-200 text-surface-500 hover:border-surface-300 dark:border-surface-800 dark:text-surface-400"
                      }`}
                    >
                      {g.label}
                    </button>
                  )
                })}
              </div>
              <p className="text-xs text-surface-500">
                Goal menentukan sudut konten yang dibuat AI (mis. Engagement → hook & pertanyaan terbuka).
              </p>
            </div>

            {/* CTA Links — link produk di-reply otomatis, bukan di post utama */}
            <div className="space-y-1.5">
              <Label className="text-sm text-surface-700 dark:text-surface-300">
                CTA links ({form.links.length}/{MAX_LINKS})
              </Label>
              {form.links.map((l, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Link2 className="h-4 w-4 shrink-0 text-surface-400" />
                  <Input
                    placeholder="Nama produk (mis. Sepatu Nike Air)"
                    value={l.title}
                    onChange={(e) => updateLink(i, { title: e.target.value })}
                    className="flex-1"
                  />
                  {l.type !== "bio" && (
                    <Input
                      placeholder="https://…"
                      value={l.url ?? ""}
                      onChange={(e) => updateLink(i, { url: e.target.value })}
                      className="flex-1"
                    />
                  )}
                  <Select
                    value={l.type === "bio" ? "bio" : "own"}
                    onValueChange={(v) =>
                      updateLink(i, {
                        type: v as CtaLink["type"],
                        ...(v === "bio" ? { url: undefined } : {}),
                      })
                    }
                  >
                    <SelectTrigger className="w-36 shrink-0" title="Jenis CTA → reply / bio">
                      <SelectValue placeholder="Tipe" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="own">Link di reply</SelectItem>
                      <SelectItem value="bio">Bio — tanpa link</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0 text-surface-400 hover:text-destructive"
                    onClick={() => removeLink(i)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              {form.links.length < MAX_LINKS && (
                <Button variant="outline" size="sm" onClick={addLink} className="gap-1">
                  <Plus className="h-4 w-4" />
                  Add link
                </Button>
              )}
              <p className="text-xs text-surface-500">
                Link tidak masuk post utama (reach post ber-link ±35% lebih rendah) — satu link dipilih
                round-robin &amp; di-reply otomatis 23–43 menit setelah post terbit. Reply tanpa hashtag:
                Threads tidak punya sistem hashtag, jadi community/topic di reply selalu kosong.
              </p>
            </div>

            {/* Status topik terkini (trending context) */}
            {selectedPersona && (
              <div className="rounded-lg border border-surface-200 dark:border-surface-800">
                <div className="flex items-center justify-between gap-2 p-2.5">
                  <button
                    type="button"
                    onClick={() => setTrendingOpen((v) => !v)}
                    disabled={trendingPolling || !trending || trending.items.length === 0}
                    aria-expanded={trendingOpen}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs text-surface-500 disabled:cursor-default"
                  >
                    {trendingPolling ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary-500" />
                        <span>Menyiapkan topik terkini…</span>
                      </>
                    ) : trending && !trending.providerConfigured ? (
                      <span>
                        Topik terkini nonaktif — tambah TAVILY_API_KEY/SERPER_API_KEY di .env lalu
                        restart API + worker
                      </span>
                    ) : trending && trending.items.length > 0 ? (
                      <>
                        <Flame className="h-3.5 w-3.5 shrink-0 text-primary-500" />
                        <span className="truncate">
                          Topik terkini: {trending.items.length} item ·{" "}
                          {formatTime(trending.fetchedAt)}
                        </span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 shrink-0 text-surface-400 transition-transform ${
                            trendingOpen ? "" : "-rotate-90"
                          }`}
                        />
                      </>
                    ) : (
                      <span>Topik terkini: belum tersedia</span>
                    )}
                  </button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 shrink-0 gap-1 text-xs"
                    onClick={handleRefreshTrending}
                    disabled={!selectedPersona || trendingPolling}
                  >
                    <RefreshCw className="h-3 w-3" />
                    Refresh
                  </Button>
                </div>

                {trendingOpen && trending && trending.items.length > 0 && (
                  <div className="max-h-56 space-y-1 overflow-y-auto border-t border-surface-200 px-2 py-2 dark:border-surface-800">
                    {trending.items.map((item, i) => (
                      <a
                        key={item.url || i}
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex items-start gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-surface-100 dark:hover:bg-surface-800/60"
                      >
                        <span className="mt-0.5 min-w-0 flex-1 leading-snug text-surface-700 group-hover:text-primary-600 dark:text-surface-300 dark:group-hover:text-primary-300">
                          {item.title}
                        </span>
                        <span className="mt-0.5 flex shrink-0 items-center gap-1 text-[10px] text-surface-400">
                          {item.publishedAt ? (
                            <span className="hidden sm:inline">{formatShortDate(item.publishedAt)}</span>
                          ) : null}
                          {item.source}
                          <ExternalLink className="h-3 w-3" />
                        </span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </CollapsibleSection>

          {/* 2. Generate sample posts */}
          <CollapsibleSection
            title="Generate sample posts"
            description="Buat hingga 3 draft teks dari persona"
          >
            <div className="space-y-1.5">
              <Label className="text-sm text-surface-700 dark:text-surface-300">
                Topic (optional)
              </Label>
              <Input
                placeholder="e.g. tips memulai bisnis online"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                disabled={generating}
              />
            </div>

            {generating && (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="rounded-lg border border-surface-200 p-4 dark:border-surface-800">
                    <Skeleton className="mb-2 h-4 w-3/4" />
                    <Skeleton className="mb-1 h-4 w-1/2" />
                    <Skeleton className="h-4 w-2/3" />
                  </div>
                ))}
              </div>
            )}

            {drafts && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-surface-500">
                  Choose a draft:
                </p>
                {drafts.length === 0 && (
                  <p className="text-sm text-surface-500">
                    No drafts generated — try again with a topic.
                  </p>
                )}
                {drafts.map((draft, i) => (
                  <div
                    key={draft.id}
                    className="group relative rounded-lg border border-surface-200 p-4 transition-colors hover:border-primary-300 hover:bg-primary-50/50 dark:border-surface-800 dark:hover:border-primary-700 dark:hover:bg-primary-950/50"
                  >
                    <Badge variant="outline" className="mb-2">
                      Draft {i + 1}
                      {humanizedIdx.has(i) ? " · Humanized" : ""}
                    </Badge>
                    <p className="mb-2 text-sm leading-relaxed text-surface-700 dark:text-surface-300">
                      {draft.text}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1 text-xs"
                        onClick={() => handleHumanize(i, draft.text)}
                        disabled={humanizingIdx !== null}
                      >
                        {humanizingIdx === i ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Wand2 className="h-3 w-3" />
                        )}
                        Humanize
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1 text-xs"
                        onClick={() => handleCopyDraft(draft.text)}
                      >
                        <Copy className="h-3 w-3" />
                        Copy
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1 text-xs"
                        onClick={() => onUseDraft(draft.text)}
                      >
                        Use this draft
                        <ChevronRight className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CollapsibleSection>

          {/* 3. Learning notes (auto-tuned dari performa) */}
          {selectedPersona?.learningNotes && (
            <CollapsibleSection
              title="Learning notes"
              description="Auto-tuned dari performa post — dipakai sebagai konteks"
              defaultOpen={false}
            >
              <div className="flex items-start gap-2 rounded-lg border border-surface-200 p-3 dark:border-surface-800">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary-500" />
                <p className="text-xs leading-relaxed text-surface-600 dark:text-surface-400">
                  {selectedPersona.learningNotes}
                </p>
              </div>
            </CollapsibleSection>
          )}

          {/* Trend format aktif (guard expired) — computed di BE */}
          {selectedPersona?.trendActive && selectedPersona?.trendNote && (
              <div className="flex items-start justify-between gap-2 rounded-lg border border-primary-500/30 bg-primary-500/5 p-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-primary-700 dark:text-primary-300">
                    <TrendingUp className="mr-1 inline h-3.5 w-3.5" />
                    Trend aktif: {(selectedPersona.trendNote as { name?: string }).name ?? "Trend"}
                  </p>
                  <p className="mt-0.5 text-xs text-surface-500">
                    Kadaluarsa {selectedPersona.trendExpiresInDays} hari lagi · dipakai sebagai konteks generate
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="shrink-0 gap-1 text-xs"
                  onClick={handleClearTrend}
                  disabled={savingTrend}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus
                </Button>
              </div>
            )}

          {/* 4. Daily auto-post automation */}
          <CollapsibleSection
            title="Daily auto-post"
            description="Jadwal otomatis, slot waktu, & cancel automation"
          >
            <AiAutomationPanel
              accountId={activeAccount?.id}
              personas={personas}
              selectedPersonaId={selectedId}
            />
          </CollapsibleSection>

          {/* 5. Reference analysis (markdown / CSV / link) */}
          <CollapsibleSection
            title="Reference analysis"
            description="Analisis materi referensi untuk memperkaya persona"
            defaultOpen={false}
          >
            <AiReferencePanel
              personas={personas}
              selectedPersonaId={selectedId}
              accountId={activeAccount?.id}
              onPersonaCreated={handlePersonaCreated}
            />
          </CollapsibleSection>

          {/* Sticky action bar — selalu terlihat saat scroll */}
          <div className="sticky bottom-0 z-10 -mx-1 space-y-2 rounded-t-xl border-t border-surface-200 bg-white/95 px-3 pb-2 pt-3 backdrop-blur dark:border-surface-800 dark:bg-surface-950/95">
            {error && (
              <p className="text-xs font-medium text-red-500">{error}</p>
            )}
            <div className="flex items-center gap-2">
              <Button
                onClick={handleSave}
                disabled={saving || !form.displayName.trim()}
                className="flex-1 gap-2"
                variant="outline"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {selectedId ? "Update persona" : "Save persona"}
              </Button>
              <Button
                onClick={handleGenerate}
                disabled={generating || !selectedPersona}
                className="flex-1 gap-2"
              >
                {generating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Wand2 className="h-4 w-4" />
                )}
                Generate 3 drafts
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Konfirmasi hapus persona */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus persona?</DialogTitle>
            <DialogDescription>
              Persona <span className="font-medium text-surface-900 dark:text-surface-50">
                {deleteTarget?.displayName}
              </span>{" "}
              akan dihapus permanen. Postingan yang sudah dijadwalkan tidak ikut terhapus, tapi
              automation yang memakai persona ini harus dimatikan dulu.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDeletePersona}
              disabled={deleting}
              className="gap-2"
            >
              {deleting && <Trash2 className="h-4 w-4 animate-pulse" />}
              Ya, hapus
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function formatAudience(audience: Persona["targetAudience"]): string {
  if (!audience) return ""
  const parts: string[] = []
  if (audience.geo) parts.push(`geo: ${audience.geo}`)
  if (Array.isArray(audience.interests) && audience.interests.length > 0) {
    parts.push(`interests: ${audience.interests.join(", ")}`)
  }
  if (audience.timezone) parts.push(`timezone: ${audience.timezone}`)
  return parts.join(", ")
}

function formatTime(iso: string | null): string {
  if (!iso) return "—"
  try {
    return new Date(iso).toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    })
  } catch {
    return "—"
  }
}

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
    })
  } catch {
    return ""
  }
}
