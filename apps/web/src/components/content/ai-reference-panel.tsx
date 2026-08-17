"use client"

import { useRef, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { Persona } from "@/types"
import { FileSearch, Loader2, Upload, Wand2, CheckCircle2, TrendingUp, Trash2 } from "lucide-react"
import {
  analyzeReference,
  savePersona,
  analyzeThreadsProfile,
  analyzeTrend,
} from "@/lib/api-client"

interface AiReferencePanelProps {
  personas: Persona[]
  selectedPersonaId: string | null
  /** Akun Threads yang sedang aktif — persona baru / apply tips di-scope ke akun ini. */
  accountId?: string
  /** Dipanggil setelah profil Threads berhasil dianalisis & persona baru dibuat. */
  onPersonaCreated?: (personaId: string) => void
}

type Result = {
  id: string
  sourceType: string
  strengths: string[]
  recommendations: string[]
  analysis: string
  appliedToPersona: boolean
  createdPersona?: { id: string; displayName: string } | null
}

export function AiReferencePanel({ personas, selectedPersonaId, accountId, onPersonaCreated }: AiReferencePanelProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<"paste" | "file" | "url" | "profile">("paste")
  const [pasteText, setPasteText] = useState("")
  const [url, setUrl] = useState("")
  const [profileUrl, setProfileUrl] = useState("")
  const [fileName, setFileName] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [applying, setApplying] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [trendMode, setTrendMode] = useState(false)
  const [trendTtl, setTrendTtl] = useState(7)
  const [trendResult, setTrendResult] = useState<{
    name: string
    mechanics: string[]
    examples: string[]
  } | null>(null)
  const [savingTrend, setSavingTrend] = useState(false)

  const activePersona = personas.find((p) => p.isActive) ?? personas[0] ?? null
  const personaForApply = selectedPersonaId ?? activePersona?.id ?? null

  const readFile = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result ?? ""))
      reader.onerror = () => reject(new Error("Failed to read file"))
      reader.readAsText(file)
    })

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    const ok = /\.(md|markdown|csv|txt)$/i.test(file.name)
    if (!ok) {
      setError("Hanya file .md / .markdown / .csv / .txt")
      return
    }
    setError(null)
    setFileName(file.name)
    try {
      const text = await readFile(file)
      setPasteText(text)
    } catch {
      setError("Gagal membaca file")
    }
  }

  const handleAnalyze = async () => {
    setError(null)
    setLoading(true)
    setResult(null)
    try {
      if (mode === "profile") {
        const res = await analyzeThreadsProfile(profileUrl.trim(), accountId)
        setResult({
          id: res.persona.id,
          sourceType: "threads_profile",
          strengths: res.strengths ?? [],
          recommendations: res.recommendations ?? [],
          analysis: res.analysis,
          appliedToPersona: false,
          createdPersona: { id: res.persona.id, displayName: res.persona.displayName },
        })
        onPersonaCreated?.(res.persona.id)
        return
      }
      // Trend format: ekstrak mekanika (sync, tanpa Apify)
      if (trendMode && mode === "paste") {
        const res = await analyzeTrend(pasteText.trim())
        setTrendResult(res)
        return
      }
      const payload =
        mode === "url"
          ? { type: "url" as const, url: url.trim() }
          : { type: "markdown" as const, content: pasteText }
      const res = await analyzeReference({
        ...payload,
        personaId: personaForApply ?? undefined,
      })
      setResult(res)
    } catch (err) {
      const data = (err as { response?: { data?: { error?: { message?: string }; message?: string } } })
        ?.response?.data
      setError(
        data?.error?.message ||
          data?.message ||
          "Analisis gagal. Periksa koneksi, atau paste teks post-nya langsung.",
      )
    } finally {
      setLoading(false)
    }
  }

  const handleSaveTrend = async () => {
    if (!personaForApply || !trendResult) return
    setSavingTrend(true)
    setError(null)
    try {
      const persona = personas.find((p) => p.id === personaForApply)
      await savePersona({
        id: personaForApply,
        displayName: persona?.displayName ?? "Persona",
        accountId,
        trendNote: trendResult as unknown as Record<string, unknown>,
        trendTtlDays: trendTtl,
      })
      setTrendResult({ ...trendResult, name: `${trendResult.name} (tersimpan)` })
    } catch {
      setError("Gagal menyimpan trend — coba lagi.")
    } finally {
      setSavingTrend(false)
    }
  }

  const handleClearTrend = async () => {
    if (!personaForApply) return
    setSavingTrend(true)
    setError(null)
    try {
      const persona = personas.find((p) => p.id === personaForApply)
      await savePersona({
        id: personaForApply,
        displayName: persona?.displayName ?? "Persona",
        accountId,
        trendNote: null,
      })
      setTrendResult(null)
    } catch {
      setError("Gagal menghapus trend — coba lagi.")
    } finally {
      setSavingTrend(false)
    }
  }

  const handleApply = async () => {
    if (!personaForApply || !result || result.recommendations.length === 0) return
    setApplying(true)
    setError(null)
    try {
      const persona = personas.find((p) => p.id === personaForApply)
      const tips = result.recommendations.map((r) => `- ${r}`).join("\n")
      const existing = persona?.learningNotes ?? ""
      const merged = existing ? `${existing}\n${tips}` : tips
      await savePersona({
        id: personaForApply,
        displayName: persona?.displayName ?? "Persona",
        accountId,
        learningNotes: merged.slice(-2000),
      })
      setResult({ ...result, appliedToPersona: true })
    } catch {
      setError("Gagal apply tips ke persona")
    } finally {
      setApplying(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-primary-600">
            <FileSearch className="h-4 w-4 text-white" />
          </div>
          <div>
            <CardTitle className="text-sm font-medium">
              Reference Analysis
            </CardTitle>
            <CardDescription>
              Analisa markdown / CSV / link — dapatkan strengths & recommendations
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Mode tabs */}
        <div className="flex gap-1 rounded-lg border border-surface-200 p-1 dark:border-surface-800">
          {(
            [
              { id: "paste", label: "Paste text" },
              { id: "file", label: "Upload file" },
              { id: "url", label: "URL" },
              { id: "profile", label: "Profil Threads" },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`flex-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                mode === m.id
                  ? "bg-primary-500/10 text-primary-600 dark:text-primary-300"
                  : "text-surface-500 hover:text-surface-700 dark:hover:text-surface-300"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Toggle mode analisis (hanya utk Paste text) */}
        {mode === "paste" && (
          <div className="flex gap-1 rounded-lg border border-surface-200 p-1 dark:border-surface-800">
            {(
              [
                { id: false, label: "Analisis biasa" },
                { id: true, label: "Trend format" },
              ] as const
            ).map((m) => (
              <button
                key={String(m.id)}
                type="button"
                onClick={() => {
                  setTrendMode(m.id)
                  setTrendResult(null)
                }}
                className={`flex-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                  trendMode === m.id
                    ? "bg-primary-500/10 text-primary-600 dark:text-primary-300"
                    : "text-surface-500 hover:text-surface-700 dark:hover:text-surface-300"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}

        {mode === "profile" ? (
          <div className="space-y-1.5">
            <Label className="text-sm text-surface-700 dark:text-surface-300">
              URL profil Threads (publik)
            </Label>
            <Input
              placeholder="https://www.threads.com/@username"
              value={profileUrl}
              onChange={(e) => setProfileUrl(e.target.value)}
              disabled={loading}
            />
            <p className="text-xs text-surface-500">
              Bio + 3 post terakhir (teks) di-scrape publik (via Apify) → dianalisis LLM →{" "}
              <span className="font-medium">persona baru dibuat otomatis</span> di tab Persona.
            </p>
          </div>
        ) : mode === "url" ? (
          <div className="space-y-1.5">
            <Label className="text-sm text-surface-700 dark:text-surface-300">
              Threads permalink / URL
            </Label>
            <Input
              placeholder="https://www.threads.com/@username/post/..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={loading}
            />
            <p className="text-xs text-surface-500">
              Permalink post milik akun terhubung dibaca via API; URL profil (@username) diambil
              bio + post terakhir; URL lain di-fetch publik — jika gagal, paste teksnya.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label className="text-sm text-surface-700 dark:text-surface-300">
              {mode === "file" ? "File referensi" : "Paste konten referensi"}
            </Label>
            {trendMode && mode === "paste" && (
              <div className="flex items-center gap-2">
                <Select value={String(trendTtl)} onValueChange={(v) => setTrendTtl(Number(v))}>
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="TTL" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="3">Aktif 3 hari</SelectItem>
                    <SelectItem value="7">Aktif 7 hari</SelectItem>
                    <SelectItem value="14">Aktif 14 hari</SelectItem>
                  </SelectContent>
                </Select>
                <span className="text-xs text-surface-500">
                  Trend aktif otomatis kadaluarsa setelah TTL.
                </span>
              </div>
            )}
            {mode === "file" && (
              <div className="flex items-center gap-2">
                <Input
                  ref={fileRef}
                  type="file"
                  accept=".md,.markdown,.csv,.txt"
                  className="hidden"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileRef.current?.click()}
                  className="gap-2"
                  disabled={loading}
                >
                  <Upload className="h-4 w-4" />
                  {fileName ?? "Pilih file .md / .csv"}
                </Button>
              </div>
            )}
            <Textarea
              rows={5}
              placeholder="Paste isi markdown/CSV di sini (maks 50.000 karakter)..."
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              disabled={loading}
            />
          </div>
        )}

        {error && <p className="text-xs font-medium text-red-500">{error}</p>}

        <Button
          onClick={handleAnalyze}
          disabled={
            loading ||
            (mode === "profile"
              ? !profileUrl.trim()
              : mode === "url"
                ? !url.trim()
                : !pasteText.trim())
          }
          className="w-full gap-2"
          variant="outline"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
          {mode === "profile" ? "Analisis & buat persona" : "Analyze reference"}
        </Button>

        {trendResult && (
          <div className="space-y-2 rounded-lg border border-surface-200 p-3 dark:border-surface-800">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-surface-900 dark:text-surface-100">
                <TrendingUp className="mr-1 inline h-4 w-4" />
                {trendResult.name}
              </p>
              <Badge variant="outline">Trend format</Badge>
            </div>
            {trendResult.mechanics.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-surface-500">
                  Mekanika
                </p>
                <ul className="list-inside list-disc space-y-1 text-sm text-surface-600 dark:text-surface-400">
                  {trendResult.mechanics.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
            )}
            {trendResult.examples.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-surface-500">
                  Contoh
                </p>
                <ul className="list-inside list-disc space-y-1 text-sm text-surface-600 dark:text-surface-400">
                  {trendResult.examples.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
            {personaForApply && (
              <Button
                onClick={handleSaveTrend}
                disabled={savingTrend}
                className="w-full gap-2"
                size="sm"
              >
                {savingTrend ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Simpan sebagai trend aktif
              </Button>
            )}
            {!personaForApply && (
              <p className="text-xs text-surface-500">
                Pilih persona dulu utk menyimpan trend.
              </p>
            )}
          </div>
        )}
        {result && (
          <div className="space-y-3 rounded-lg border border-surface-200 p-4 dark:border-surface-800">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{result.sourceType}</Badge>
              {result.createdPersona && (
                <Badge className="gap-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Persona &quot;{result.createdPersona.displayName}&quot; dibuat
                </Badge>
              )}
              {result.appliedToPersona && (
                <Badge className="gap-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Applied to persona
                </Badge>
              )}
            </div>

            <p className="text-sm leading-relaxed text-surface-600 dark:text-surface-400">
              {result.analysis}
            </p>

            {result.strengths.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-surface-500">
                  Strengths
                </p>
                <ul className="list-inside list-disc space-y-1 text-sm text-surface-600 dark:text-surface-400">
                  {result.strengths.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
            )}

            {result.recommendations.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-surface-500">
                  Recommendations
                </p>
                <ul className="list-inside list-disc space-y-1 text-sm text-surface-600 dark:text-surface-400">
                  {result.recommendations.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}

            {!result.appliedToPersona && personaForApply && (
              <Button
                onClick={handleApply}
                disabled={applying || result.recommendations.length === 0}
                className="w-full gap-2"
                size="sm"
              >
                {applying ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Apply tips to persona
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
