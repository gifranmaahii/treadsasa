"use client"

import { useState, useEffect } from "react"
import { Composer, type ComposerPreviewState } from "@/components/content/composer"
import { PostPreview } from "@/components/content/post-preview"
import { LLMGenerator } from "@/components/content/llm-generator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "sonner"

export default function ContentPage() {
  const [composerText, setComposerText] = useState("")
  const [composerDate, setComposerDate] = useState<Date | undefined>()
  const [previewState, setPreviewState] = useState<ComposerPreviewState>({ text: "" })
  const [tab, setTab] = useState<"compose" | "generate">("compose")

  // Prefill tanggal dari /content?date=YYYY-MM-DD (dipakai CTA kalender)
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const params = new URLSearchParams(window.location.search)
      const dateParam = params.get("date")
      if (!dateParam) return
      const parsed = new Date(`${dateParam}T12:00:00`)
      if (Number.isNaN(parsed.getTime())) return
      if (cancelled) return
      setComposerDate(parsed)
      setTab("compose")
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const handleUseDraft = (text: string) => {
    setComposerText(text)
    // Tabs controlled — Radix Tabs mengabaikan .click() sintetis (aktivasi via pointerdown/keydown)
    setTab("compose")
    toast.success("Draft dimuat ke composer")
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50">
          Content Studio
        </h1>
        <p className="text-sm text-surface-500">
          Create, generate, and publish your Threads content
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Main composer area */}
        <div className="space-y-6 lg:col-span-3">
          <Tabs value={tab} onValueChange={(v) => setTab(v as "compose" | "generate")}>
            <TabsList>
              <TabsTrigger value="compose" data-value="compose">
                Compose
              </TabsTrigger>
              <TabsTrigger value="generate" data-value="generate">
                AI Generate
              </TabsTrigger>
            </TabsList>
            <TabsContent value="compose">
              <Composer
                key={composerText}
                initialText={composerText}
                initialDate={composerDate}
                onClose={() => setComposerText("")}
                onPreviewChange={setPreviewState}
              />
            </TabsContent>
            <TabsContent value="generate">
              <LLMGenerator onUseDraft={handleUseDraft} />
            </TabsContent>
          </Tabs>
        </div>

        {/* Preview panel */}
        <div className="lg:col-span-2">
          <div className="sticky top-24">
            <h3 className="mb-3 text-sm font-medium text-surface-500">
              Preview
            </h3>
            <PostPreview
              text={previewState.text || "Your post preview will appear here..."}
              segments={previewState.segments}
              locationName={previewState.locationName}
              textEntities={previewState.textEntities}
              mediaUrls={previewState.mediaUrls}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
