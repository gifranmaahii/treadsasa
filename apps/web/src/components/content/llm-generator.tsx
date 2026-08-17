"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import type { ToneOption, LengthOption, LLMDraft } from "@/types"
import { Sparkles, Wand2, ChevronRight, Loader2, Copy } from "lucide-react"
import { generateLLMDrafts, humanizeDraft } from "@/lib/api-client"
import { useActiveAccount } from "@/hooks/use-active-account"
import { toast } from "sonner"
import { AiPersonaForm } from "./ai-persona-form"

interface LLMGeneratorProps {
  onUseDraft: (text: string) => void
}

const toneOptions: { value: ToneOption; label: string }[] = [
  { value: "casual", label: "Casual" },
  { value: "professional", label: "Professional" },
  { value: "witty", label: "Witty" },
  { value: "inspirational", label: "Inspirational" },
  { value: "educational", label: "Educational" },
]

const lengthOptions: { value: LengthOption; label: string; desc: string }[] = [
  { value: "short", label: "Short", desc: "< 100 chars" },
  { value: "medium", label: "Medium", desc: "200-300 chars" },
  { value: "long", label: "Long", desc: "400-500 chars" },
]

export function LLMGenerator({ onUseDraft }: LLMGeneratorProps) {
  const { activeAccount } = useActiveAccount()
  const [topic, setTopic] = useState("")
  const [tone, setTone] = useState<ToneOption>("casual")
  const [length, setLength] = useState<LengthOption>("medium")
  const [loading, setLoading] = useState(false)
  const [drafts, setDrafts] = useState<LLMDraft[] | null>(null)
  const [humanizingIdx, setHumanizingIdx] = useState<number | null>(null)
  const [humanizedIdx, setHumanizedIdx] = useState<Set<number>>(new Set())

  const handleGenerate = async () => {
    if (!topic.trim()) return
    setLoading(true)
    setDrafts(null)

    try {
      const result = await generateLLMDrafts({
        topic: topic.trim(),
        tone,
        length,
        accountId: activeAccount?.id,
      })
      setDrafts(Array.isArray(result.drafts) ? result.drafts : [])
    } catch {
      setDrafts([])
    } finally {
      setLoading(false)
    }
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

  return (
    <Tabs defaultValue="persona">
      <TabsList className="w-full">
        <TabsTrigger value="persona" className="flex-1">
          Persona
        </TabsTrigger>
        <TabsTrigger value="quick" className="flex-1">
          Quick generate
        </TabsTrigger>
      </TabsList>
      <TabsContent value="persona" className="mt-4">
        <AiPersonaForm onUseDraft={onUseDraft} />
      </TabsContent>
      <TabsContent value="quick" className="mt-4">
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-purple-500 to-primary-600">
            <Sparkles className="h-4 w-4 text-white" />
          </div>
          <div>
            <CardTitle className="text-sm font-medium">
              AI Content Generator
            </CardTitle>
            <CardDescription>
              Generate post drafts with AI
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Topic Input */}
        <div>
          <label className="mb-1.5 block text-sm font-medium text-surface-700 dark:text-surface-300">
            Topic
          </label>
          <Input
            placeholder="What do you want to post about?"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            disabled={loading}
          />
        </div>

        {/* Tone Selector */}
        <div>
          <label className="mb-1.5 block text-sm font-medium text-surface-700 dark:text-surface-300">
            Tone
          </label>
          <Tabs
            value={tone}
            onValueChange={(v) => setTone(v as ToneOption)}
            className="w-full"
          >
            <TabsList className="w-full flex-wrap h-auto gap-1 p-1">
              {toneOptions.map((opt) => (
                <TabsTrigger
                  key={opt.value}
                  value={opt.value}
                  className="flex-1 text-xs"
                >
                  {opt.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>

        {/* Length Selector */}
        <div>
          <label className="mb-1.5 block text-sm font-medium text-surface-700 dark:text-surface-300">
            Length
          </label>
          <Tabs
            value={length}
            onValueChange={(v) => setLength(v as LengthOption)}
            className="w-full"
          >
            <TabsList className="w-full">
              {lengthOptions.map((opt) => (
                <TabsTrigger
                  key={opt.value}
                  value={opt.value}
                  className="flex-1"
                >
                  {opt.label}
                  <span className="ml-1 text-[10px] opacity-60">
                    {opt.desc}
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>

        {/* Generate Button */}
        <Button
          onClick={handleGenerate}
          disabled={!topic.trim() || loading}
          className="w-full gap-2"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Generating...
            </>
          ) : (
            <>
              <Wand2 className="h-4 w-4" />
              Generate Drafts
            </>
          )}
        </Button>

        {/* Loading Skeleton */}
        {loading && (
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

        {/* Draft Results */}
        {drafts && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-surface-500">
              Choose a draft:
            </p>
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
      </CardContent>
    </Card>
      </TabsContent>
    </Tabs>
  )
}
