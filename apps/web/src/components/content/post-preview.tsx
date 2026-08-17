"use client"

import { Card } from "@/components/ui/card"
import { MapPin } from "lucide-react"

import { THREADS_LIMITS } from "@threadsage/shared"
const MAX_TEXT_LENGTH = THREADS_LIMITS.MAX_TEXT_LENGTH

interface PostPreviewProps {
  text: string
  segments?: string[]
  mediaUrls?: string[]
  locationName?: string
  textEntities?: Array<{ offset: number; length: number; entityType?: string }>
}

export function PostPreview({
  text,
  segments,
  mediaUrls,
  locationName,
  textEntities,
}: PostPreviewProps) {
  const displaySegments = segments && segments.length > 1 ? segments : undefined
  const maxLen = MAX_TEXT_LENGTH
  const count = displaySegments ? displaySegments.reduce((n, s) => n + s.length, 0) : text.length
  const overLimit = count > maxLen

  const renderContent = (seg: string, segMediaUrls?: string[], segEntities?: Array<{ offset: number; length: number; entityType?: string }>) => {
    const entities = segEntities ?? textEntities
    const renderText = () => {
      if (!entities || entities.length === 0) {
        return (
          <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-surface-900 dark:text-surface-100">
            {seg}
          </p>
        )
      }

      // Build parts: normal text + spoiler spans
      const parts: Array<{ text: string; spoiler?: boolean }> = []
      let cursor = 0
      const sorted = [...entities].sort((a, b) => a.offset - b.offset)
      for (const ent of sorted) {
        if (ent.offset > cursor) {
          parts.push({ text: seg.slice(cursor, ent.offset) })
        }
        parts.push({ text: seg.slice(ent.offset, ent.offset + ent.length), spoiler: true })
        cursor = ent.offset + ent.length
      }
      if (cursor < seg.length) {
        parts.push({ text: seg.slice(cursor) })
      }

      return (
        <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-surface-900 dark:text-surface-100">
          {parts.map((part, i) =>
            part.spoiler ? (
              <span
                key={i}
                className="cursor-pointer rounded bg-surface-200 px-0.5 dark:bg-surface-700"
                title="Spoiler — click to reveal"
                onClick={(e) => {
                  const target = e.currentTarget
                  target.classList.toggle('blur-sm')
                  target.classList.toggle('select-none')
                }}
                style={{ filter: 'blur(4px)' }}
              >
                {part.text}
              </span>
            ) : (
              <span key={i}>{part.text}</span>
            ),
          )}
        </p>
      )
    }

    return (
      <div>
        {renderText()}
        {/* Media placeholder */}
        {segMediaUrls && segMediaUrls.length > 0 && (
          <div className="mt-3 overflow-hidden rounded-xl">
            {segMediaUrls.length === 1 ? (
              <div className="aspect-square w-full bg-surface-100 dark:bg-surface-800 flex items-center justify-center">
                <span className="text-xs text-surface-400">Media</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1">
                {segMediaUrls.slice(0, 4).map((_, i) => (
                  <div
                    key={i}
                    className="aspect-square bg-surface-100 dark:bg-surface-800 flex items-center justify-center"
                  >
                    <span className="text-xs text-surface-400">
                      Media {i + 1}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  const header = (
    <div className="mb-3 flex items-center justify-between">
      <span className="text-xs font-medium uppercase tracking-wide text-surface-400">
        Preview
      </span>
      <span
        className={`text-xs tabular-nums ${
          overLimit ? "font-medium text-destructive" : "text-surface-500"
        }`}
      >
        {count.toLocaleString()} / {maxLen}
      </span>
    </div>
  )

  if (displaySegments) {
    return (
      <Card className="overflow-hidden border-surface-200 dark:border-surface-800">
        <div className="border-b border-surface-200 px-4 pt-4 dark:border-surface-800">
          {header}
        </div>
        {displaySegments.map((seg, idx) => (
          <div key={idx} className="border-b border-surface-200 p-4 last:border-b-0 dark:border-surface-800">
            {idx === 0 && locationName && (
              <div className="mb-2 flex items-center gap-1 text-xs text-surface-500">
                <MapPin className="h-3 w-3" />
                <span>{locationName}</span>
              </div>
            )}

            {idx > 0 && (
              <div className="mb-2 ml-5 border-l-2 border-surface-300 pl-3 dark:border-surface-600">
                <span className="text-xs text-surface-400">Replying to thread...</span>
              </div>
            )}

            {renderContent(seg, idx === 0 ? mediaUrls : undefined, idx === 0 ? textEntities : undefined)}
          </div>
        ))}
      </Card>
    )
  }

  return (
    <Card className="overflow-hidden border-surface-200 dark:border-surface-800">
      <div className="p-4">
        {header}

        {locationName && (
          <div className="mb-2 flex items-center gap-1 text-xs text-surface-500">
            <MapPin className="h-3 w-3" />
            <span>{locationName}</span>
          </div>
        )}

        {renderContent(text, mediaUrls)}
      </div>
    </Card>
  )
}
