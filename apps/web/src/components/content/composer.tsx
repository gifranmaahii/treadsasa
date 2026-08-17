"use client"

import { useState, useCallback, useRef, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useKeyboardShortcut } from "@/hooks/use-keyboard-shortcut"
import { formatDate, formatNumber } from "@/lib/utils"
import Image from "next/image"
import {
  Send,
  CalendarClock,
  Image as ImageIcon,
  Loader2,
  X,
  Hash,
  AtSign,
  Smile,
  Film,
  Search,
  Tag,
  BarChart2,
  MapPin,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
} from "lucide-react"
import { toast } from "sonner"
import Picker from "@emoji-mart/react"
import data from "@emoji-mart/data"
import { useActiveAccount } from "@/hooks/use-active-account"
import { createPost, publishPost, schedulePost, uploadMedia, fetchMedia } from "@/lib/api-client"
import type { MediaAsset } from "@/types"
import { THREADS_LIMITS } from "@threadsage/shared"

export interface ComposerPreviewState {
  text: string
  segments?: string[]
  locationName?: string
  textEntities?: Array<{ offset: number; length: number; entityType?: string }>
  mediaUrls?: string[]
}

interface ComposerProps {
  initialText?: string
  initialDate?: Date
  onClose?: () => void
  onPreviewChange?: (state: ComposerPreviewState) => void
}

export function Composer({ initialText = "", initialDate, onClose, onPreviewChange }: ComposerProps) {
  const { activeAccount } = useActiveAccount()
  const [topicTag, setTopicTag] = useState("")
  const [segments, setSegments] = useState<string[]>([initialText])
  const [activeSegment, setActiveSegment] = useState(0)
  const [isThread, setIsThread] = useState(false)
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(initialDate)
  const [selectedTime, setSelectedTime] = useState("")
  const [selectedFiles, setSelectedFiles] = useState<File[]>([])
  const [selectedLibraryAssets, setSelectedLibraryAssets] = useState<MediaAsset[]>([])
  const [publishing, setPublishing] = useState(false)

  const [showLibrary, setShowLibrary] = useState(false)
  const [libraryAssets, setLibraryAssets] = useState<MediaAsset[]>([])
  const [libraryLoading, setLibraryLoading] = useState(false)
  const [librarySearch, setLibrarySearch] = useState("")
  const [isPoll, setIsPoll] = useState(false)
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""])
  const [locationId, setLocationId] = useState("")
  const [locationName, setLocationName] = useState("")
  const [locationQuery, setLocationQuery] = useState("")
  const [locationResults, setLocationResults] = useState<Array<{ id: string; name: string; address?: string; city?: string; country?: string }>>([])
  const [showLocationSearch, setShowLocationSearch] = useState(false)
  const [locationSearching, setLocationSearching] = useState(false)
  const [spoilerEntities, setSpoilerEntities] = useState<Array<{ offset: number; length: number }>>([])
  const [selectedSpoilerRange, setSelectedSpoilerRange] = useState<{ start: number; end: number } | null>(null)

  // GIF (GIPHY)
  const [selectedGif, setSelectedGif] = useState<{ gif_id: string; provider: "GIPHY"; previewUrl?: string; title?: string } | null>(null)
  const [showGifPicker, setShowGifPicker] = useState(false)
  const [gifQuery, setGifQuery] = useState("")
  const [gifResults, setGifResults] = useState<Array<{ id: string; title: string; previewUrl: string }>>([])
  const [gifLoading, setGifLoading] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewObjectUrls = useRef<string[]>([])
  const textareaCaretRef = useRef<{ segment: number; position: number } | null>(null)
  const [emojiOpen, setEmojiOpen] = useState(false)

  const charLimit = THREADS_LIMITS.MAX_TEXT_LENGTH

  const TOPIC_SUGGESTIONS = [
    "AI Threads",
    "Tech Threads",
    "Design Threads",
    "Travel Threads",
    "Food Threads",
    "Fitness Threads",
    "Gaming Threads",
    "Crypto Threads",
  ]
  const [topicOpen, setTopicOpen] = useState(false)
  const topicBlurTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const filteredTopics = TOPIC_SUGGESTIONS.filter((t) =>
    t.toLowerCase().includes(topicTag.trim().toLowerCase()),
  )

  const openTopicDropdown = useCallback(() => {
    if (topicBlurTimer.current) {
      clearTimeout(topicBlurTimer.current)
      topicBlurTimer.current = null
    }
    setTopicOpen(true)
  }, [])

  const closeTopicDropdown = useCallback(() => {
    if (topicBlurTimer.current) {
      clearTimeout(topicBlurTimer.current)
      topicBlurTimer.current = null
    }
    setTopicOpen(false)
  }, [])

  const scheduleCloseTopicDropdown = useCallback(() => {
    if (topicBlurTimer.current) clearTimeout(topicBlurTimer.current)
    topicBlurTimer.current = setTimeout(() => setTopicOpen(false), 120)
  }, [])

  // Expose current composer state to the parent so the preview panel stays in sync
  useEffect(() => {
    if (!onPreviewChange) return

    previewObjectUrls.current.forEach((url) => URL.revokeObjectURL(url))
    const localUrlPreviews = selectedFiles.map((file) => URL.createObjectURL(file))
    previewObjectUrls.current = localUrlPreviews

    const mediaUrls =
      localUrlPreviews.length + selectedLibraryAssets.length > 0
        ? [...localUrlPreviews, ...selectedLibraryAssets.map((asset) => asset.url)]
        : undefined

    onPreviewChange({
      text: segments[0] || "",
      segments: segments.length > 1 ? segments : undefined,
      locationName: locationName || undefined,
      textEntities:
        spoilerEntities.length > 0
          ? spoilerEntities.map((e) => ({ offset: e.offset, length: e.length, entityType: "SPOILER" }))
          : undefined,
      mediaUrls,
    })
  }, [onPreviewChange, segments, locationName, spoilerEntities, selectedFiles, selectedLibraryAssets])

  useEffect(() => {
    return () => {
      previewObjectUrls.current.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])

  // Multi-thread helpers
  const addSegment = useCallback(() => {
    if (segments.length >= THREADS_LIMITS.MAX_THREAD_SEGMENTS) return
    setSegments((prev) => [...prev, ""])
    setActiveSegment((prev) => prev + 1)
    setIsThread(true)
  }, [segments.length])

  const updateSegment = useCallback((index: number, value: string) => {
    if (value.length > charLimit) return
    setSegments((prev) => prev.map((s, i) => (i === index ? value : s)))
  }, [charLimit])

  const removeSegment = useCallback((index: number) => {
    if (segments.length <= 1) return
    setSegments((prev) => prev.filter((_, i) => i !== index))
    if (activeSegment >= segments.length - 1) {
      setActiveSegment((prev) => Math.max(0, prev - 1))
    }
    if (segments.length === 2) setIsThread(false)
  }, [segments.length, activeSegment])

  const activeText = segments[activeSegment] || ""
  const hasContent = segments.some((s) => s.trim().length > 0)
  const charsLeft = charLimit - activeText.length
  const isOverLimit = charsLeft < 0

  const selectedMediaIds = selectedLibraryAssets.map((a) => a.id)
  const totalMediaCount = selectedFiles.length + selectedLibraryAssets.length

  const togglePollMode = () => {
    setIsPoll((prev) => !prev)
    if (!isPoll) {
      setPollOptions(["", ""])
      setSelectedFiles([])
      setSelectedLibraryAssets([])
    }
  }

  const updatePollOption = (index: number, value: string) => {
    setPollOptions((prev) => prev.map((opt, i) => (i === index ? value.slice(0, THREADS_LIMITS.MAX_TEXT_LENGTH) : opt)))
  }

  const addPollOption = () => {
    if (pollOptions.length >= THREADS_LIMITS.MAX_POLL_OPTIONS) return
    setPollOptions((prev) => [...prev, ""])
  }

  const removePollOption = (index: number) => {
    if (pollOptions.length <= 2) return
    setPollOptions((prev) => prev.filter((_, i) => i !== index))
  }

  /** Payload draft post — SATU builder dipakai publish & schedule (ADR-0013). */
  const buildDraftPayload = (opts: { text: string; index: number; threadId?: string; mediaIds?: string[]; scheduledAt?: string }) => ({
    accountId: activeAccount.id,
    text: opts.text,
    status: "DRAFT" as const,
    ...(opts.scheduledAt && { scheduledAt: opts.scheduledAt }),
    ...(opts.index === 0 && opts.mediaIds && { mediaIds: opts.mediaIds }),
    ...(opts.index === 0 && validPollOptions && { pollOptions: validPollOptions }),
    ...(opts.index === 0 && locationId && { locationId, locationName }),
    ...(opts.index === 0 && topicTag.trim() && { topicTag: topicTag.trim() }),
    ...(opts.index === 0 && textEntities && { textEntities }),
    ...(opts.index === 0 && selectedGif && { gifAttachment: selectedGif }),
    ...(opts.threadId && { threadId: opts.threadId, threadIndex: opts.index }),
  })

  const handlePublishNow = async () => {
    if (!activeAccount) return
    const validSegments = segments.filter((s) => s.trim().length > 0)
    if (validSegments.length === 0 || isOverLimit) return
    if (isPoll && pollOptions.filter((o) => o.trim()).length < THREADS_LIMITS.MIN_POLL_OPTIONS) {
      toast.error(`Poll must have at least ${THREADS_LIMITS.MIN_POLL_OPTIONS} options`)
      return
    }
    setPublishing(true)
    try {
      const validPollOptions = isPoll ? pollOptions.filter((o) => o.trim()) : undefined
      const textEntities = spoilerEntities.length > 0 ? spoilerEntities.map((e) => ({ offset: e.offset, length: e.length, entityType: "SPOILER" })) : undefined
      const mediaIds = selectedFiles.length > 0 || selectedLibraryAssets.length > 0
        ? await uploadSelectedMedia()
        : undefined

      if (!isThread || validSegments.length === 1) {
        // Single post
        const post = await createPost(buildDraftPayload({ text: validSegments[0].trim(), index: 0, mediaIds }))
        await publishPost(post.id)
      } else {
        // Multi-thread: create N posts with same threadId
        const threadId = crypto.randomUUID()
        const createdPosts = []
        for (let i = 0; i < validSegments.length; i++) {
          const post = await createPost(
            buildDraftPayload({ text: validSegments[i].trim(), index: i, threadId, mediaIds }),
          )
          createdPosts.push(post)
        }
        // Publish first post; worker will chain the rest
        await publishPost(createdPosts[0].id)
      }

       toast.success("Post queued for publishing!")
       setSegments([""])
       setActiveSegment(0)
       setIsThread(false)
       setTopicTag("")
       setIsPoll(false)
       setPollOptions(["", ""])
       setLocationId("")
       setLocationName("")
       setSpoilerEntities([])
       setSelectedDate(undefined)
       setSelectedTime("")
       setSelectedFiles([])
       setSelectedLibraryAssets([])
       setSelectedGif(null)
      } catch {
        toast.error("Failed to publish post. Please try again.")
      } finally {
        setPublishing(false)
        onClose?.()
      }
    }

  const handleToolbarAction = (action: string) => {
    if (action === "image") {
      fileInputRef.current?.click()
      return
    }
    const symbol =
      action === "mention" ? "@" :
      action === "hashtag" ? "#" : ""
    if (symbol) updateSegment(activeSegment, activeText + symbol)
  }

  const insertEmoji = (emoji: string) => {
    const caret = textareaCaretRef.current
    const current = activeText
    const pos =
      caret && caret.segment === activeSegment
        ? Math.min(caret.position, current.length)
        : current.length
    const next = current.slice(0, pos) + emoji + current.slice(pos)
    if (next.length <= charLimit) {
      updateSegment(activeSegment, next)
      textareaCaretRef.current = { segment: activeSegment, position: pos + emoji.length }
    }
  }

  const handleTextSelect = (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
    const target = e.currentTarget
    const start = target.selectionStart
    const end = target.selectionEnd
    textareaCaretRef.current = { segment: activeSegment, position: start }
    if (start !== end) {
      setSelectedSpoilerRange({ start, end })
    } else {
      setSelectedSpoilerRange(null)
    }
  }

  const markSpoiler = () => {
    if (!selectedSpoilerRange) return
    const { start, end } = selectedSpoilerRange
    if (start >= end) return
    setSpoilerEntities((prev) => [...prev, { offset: start, length: end - start }])
    setSelectedSpoilerRange(null)
  }

  const removeSpoilerEntity = (index: number) => {
    setSpoilerEntities((prev) => prev.filter((_, i) => i !== index))
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return
    setSelectedFiles((prev) => [...prev, ...files])
    e.target.value = ""
  }

  const removeFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index))
  }

  const removeLibraryAsset = (id: string) => {
    setSelectedLibraryAssets((prev) => prev.filter((a) => a.id !== id))
  }

  const moveFile = (index: number, direction: -1 | 1) => {
    setSelectedFiles((prev) => {
      const target = index + direction
      if (target < 0 || target >= prev.length) return prev
      const next = [...prev]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  const moveLibraryAsset = (index: number, direction: -1 | 1) => {
    setSelectedLibraryAssets((prev) => {
      const target = index + direction
      if (target < 0 || target >= prev.length) return prev
      const next = [...prev]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  // Upload local files to the media library and return their media IDs.
  // Merges with library assets already picked, preserving carousel order.
  const uploadSelectedMedia = async (): Promise<string[]> => {
    const uploadedIds: string[] = []
    for (const file of selectedFiles) {
      try {
        const res = await uploadMedia(file)
        uploadedIds.push(res.id)
      } catch {
        toast.error(`Failed to upload ${file.name}`)
        throw new Error(`Upload failed for ${file.name}`)
      }
    }
    return [...uploadedIds, ...selectedLibraryAssets.map((a) => a.id)]
  }

  const loadLibrary = useCallback(async () => {
    setLibraryLoading(true)
    try {
      const data = await fetchMedia()
      // fetchMedia mengembalikan { data: [...], meta } (paginated) — ambil list-nya
      setLibraryAssets(Array.isArray(data) ? data : (data?.data ?? []))
    } catch {
      setLibraryAssets([])
      toast.error("Failed to load media library")
    } finally {
      setLibraryLoading(false)
    }
  }, [])

  const handleOpenLibrary = () => {
    setShowLibrary(true)
    setLibrarySearch("")
    loadLibrary()
  }

  const toggleLibraryAsset = (asset: MediaAsset) => {
    setSelectedLibraryAssets((prev) => {
      const exists = prev.find((a) => a.id === asset.id)
      if (exists) return prev.filter((a) => a.id !== asset.id)
      return [...prev, asset]
    })
  }

  // ── GIF (GIPHY) ──
  const fetchGiphyGifs = useCallback(async (query: string) => {
    const apiKey = process.env.NEXT_PUBLIC_GIPHY_API_KEY
    if (!apiKey) {
      setGifResults([])
      return
    }
    setGifLoading(true)
    try {
      const endpoint = query.trim()
        ? `https://api.giphy.com/v1/gifs/search?api_key=${apiKey}&q=${encodeURIComponent(query.trim())}&limit=20&rating=g`
        : `https://api.giphy.com/v1/gifs/trending?api_key=${apiKey}&limit=20&rating=g`
      const res = await fetch(endpoint)
      if (!res.ok) {
        setGifResults([])
        return
      }
      const data = await res.json()
      const results = (data.data || []).map((g: { id: string; title: string; images?: Record<string, { url?: string }> }) => ({
        id: g.id,
        title: g.title,
        previewUrl: g.images?.fixed_width?.url || "",
      }))
      setGifResults(results)
    } catch {
      setGifResults([])
    } finally {
      setGifLoading(false)
    }
  }, [])

  const handleOpenGifPicker = () => {
    setShowGifPicker(true)
    setGifQuery("")
    fetchGiphyGifs("")
  }

  const selectGif = (gif: { id: string; title: string; previewUrl: string }) => {
    setSelectedGif({ gif_id: gif.id, provider: "GIPHY", previewUrl: gif.previewUrl, title: gif.title })
    setShowGifPicker(false)
  }

  const handleSchedule = async () => {
    if (!activeAccount || !selectedDate || !selectedTime) return
    const validSegments = segments.filter((s) => s.trim().length > 0)
    if (validSegments.length === 0 || isOverLimit) return
    if (isPoll && pollOptions.filter((o) => o.trim()).length < THREADS_LIMITS.MIN_POLL_OPTIONS) {
      toast.error(`Poll must have at least ${THREADS_LIMITS.MIN_POLL_OPTIONS} options`)
      return
    }
    setPublishing(true)
    try {
      const scheduledAt = new Date(selectedDate)
      const [hours, minutes] = selectedTime.split(":").map(Number)
      scheduledAt.setHours(hours, minutes, 0, 0)
      const validPollOptions = isPoll ? pollOptions.filter((o) => o.trim()) : undefined
      const textEntities = spoilerEntities.length > 0 ? spoilerEntities.map((e) => ({ offset: e.offset, length: e.length, entityType: "SPOILER" })) : undefined
      const mediaIds = selectedFiles.length > 0 || selectedLibraryAssets.length > 0
        ? await uploadSelectedMedia()
        : undefined

      if (!isThread || validSegments.length === 1) {
        const post = await createPost(
          buildDraftPayload({ text: validSegments[0].trim(), index: 0, mediaIds, scheduledAt: scheduledAt.toISOString() }),
        )
        await schedulePost(post.id, scheduledAt.toISOString())
      } else {
        const threadId = crypto.randomUUID()
        for (let i = 0; i < validSegments.length; i++) {
          await createPost(
            buildDraftPayload({ text: validSegments[i].trim(), index: i, threadId, mediaIds, scheduledAt: scheduledAt.toISOString() }),
          )
        }
      }

       toast.success("Post scheduled!")
       setSegments([""])
       setActiveSegment(0)
       setIsThread(false)
       setTopicTag("")
       setIsPoll(false)
       setPollOptions(["", ""])
       setLocationId("")
       setLocationName("")
       setSpoilerEntities([])
       setSelectedDate(undefined)
       setSelectedTime("")
       setSelectedFiles([])
       setSelectedLibraryAssets([])
       setSelectedGif(null)
      } catch {
        toast.error("Failed to schedule post. Please try again.")
      } finally {
        setPublishing(false)
        onClose?.()
      }
    }

  // Cmd+Enter to publish
  const handleKeyShortcut = useCallback(
    (e: KeyboardEvent) => {
      if (e.metaKey && e.key === "Enter") {
        handlePublishNow()
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [segments, isOverLimit, isPoll, pollOptions, locationId, selectedFiles, selectedLibraryAssets, spoilerEntities, selectedGif, activeAccount],
  )

  useKeyboardShortcut({
    key: "Enter",
    modifier: "metaKey",
    handler: handleKeyShortcut,
    enabled: hasContent && !isOverLimit,
  })

  const canSchedule = selectedDate && selectedTime
  const canPublish = hasContent && !isOverLimit

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-medium">
          Compose Post
        </CardTitle>
        {onClose && (
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Topic Tag */}
        <div className="flex items-center gap-2">
          <Tag className="h-4 w-4 shrink-0 text-surface-400" />
          <div className="relative flex-1">
            <Input
              placeholder="Topic tag (e.g. Tech, Food)"
              value={topicTag}
              onChange={(e) => {
                const v = e.target.value
                if (v.length <= THREADS_LIMITS.MAX_TOPIC_TAG_LENGTH && !v.includes(".") && !v.includes("&")) {
                  setTopicTag(v)
                  setTopicOpen(true)
                }
              }}
              onFocus={() => setTopicOpen(true)}
              onBlur={scheduleCloseTopicDropdown}
              onKeyDown={(e) => {
                if (e.key === "Escape") closeTopicDropdown()
                if (e.key === "Enter" && topicTag.trim() !== "") closeTopicDropdown()
              }}
              className="h-8 text-sm"
              maxLength={THREADS_LIMITS.MAX_TOPIC_TAG_LENGTH}
              disabled={isPoll}
            />
            {topicOpen && (
              <div className="absolute left-0 top-full z-50 mt-1 w-full rounded-xl border border-surface-200 bg-white p-1 shadow-lg dark:border-surface-800 dark:bg-surface-900">
                <ul className="max-h-60 overflow-auto">
                  {filteredTopics.map((t) => (
                    <li key={t}>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setTopicTag(t)
                          closeTopicDropdown()
                        }}
                        className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-surface-100 dark:hover:bg-surface-800"
                      >
                        {t}
                      </button>
                    </li>
                  ))}
                  {topicTag.trim() !== "" &&
                    !TOPIC_SUGGESTIONS.some((t) => t.toLowerCase() === topicTag.trim().toLowerCase()) && (
                    <li>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setTopicTag(topicTag.trim())
                          closeTopicDropdown()
                        }}
                        className="w-full rounded px-2 py-1.5 text-left text-sm text-primary-600 hover:bg-surface-100 dark:hover:bg-surface-800"
                      >
                        Use &quot;{topicTag.trim()}&quot;
                      </button>
                    </li>
                  )}
                  {filteredTopics.length === 0 && topicTag.trim() === "" && (
                    <li className="px-2 py-1.5 text-sm text-surface-400">
                      Type to search topics or create your own
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>
          {topicTag && (
            <Badge variant="secondary" className="text-xs">{topicTag}</Badge>
          )}
        </div>

        {/* Spoiler Entities */}
        {spoilerEntities.length > 0 && (
          <div className="space-y-1">
            <p className="text-xs font-medium text-surface-500">Spoiler text:</p>
            {spoilerEntities.map((ent, idx) => (
              <div key={idx} className="flex items-center gap-2 rounded border border-amber-200 bg-amber-50 p-1.5 dark:border-amber-800 dark:bg-amber-950">
                <span className="text-xs text-amber-700 dark:text-amber-300">
                  &quot;{activeText.slice(ent.offset, ent.offset + ent.length)}&quot;
                </span>
                <Button variant="ghost" size="icon" className="ml-auto h-4 w-4" onClick={() => removeSpoilerEntity(idx)}>
                  <X className="h-2.5 w-2.5" />
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* Poll Mode */}
        {isPoll && (
          <div className="space-y-2 rounded-lg border border-surface-200 p-3 dark:border-surface-700">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Poll Options</span>
              <Button variant="ghost" size="icon" className="h-5 w-5" onClick={togglePollMode}>
                <X className="h-3 w-3" />
              </Button>
            </div>
            {pollOptions.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Input
                  placeholder={`Option ${idx + 1}`}
                  value={opt}
                  onChange={(e) => updatePollOption(idx, e.target.value)}
                  className="h-8 text-sm"
                  maxLength={100}
                />
                {pollOptions.length > 2 && (
                  <Button variant="ghost" size="icon" className="h-5 w-5" onClick={() => removePollOption(idx)}>
                    <X className="h-3 w-3" />
                  </Button>
                )}
              </div>
            ))}
            {pollOptions.length < THREADS_LIMITS.MAX_POLL_OPTIONS && (
              <Button variant="outline" size="sm" className="w-full" onClick={addPollOption}>
                Add Option
              </Button>
            )}
          </div>
        )}

        {/* Location Picker — DISABLED sementara (butuh OAuth scope + Meta App Review) */}
        {!isPoll && (
          <div className="rounded-lg border border-surface-200 bg-surface-50 p-3 text-xs text-surface-500 dark:border-surface-700 dark:bg-surface-800/50">
            <span className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5" />
              Location tagging disabled — membutuhkan OAuth scope <code className="rounded bg-surface-200 px-1 dark:bg-surface-700">threads_location_tagging</code> + Meta App Review.
            </span>
          </div>
        )}

        {/* Text Editor */}
        {!isThread ? (
          <div className="relative">
            <Textarea
              placeholder="What's on your mind? Share your thoughts with your audience..."
              value={activeText}
              onChange={(e) => updateSegment(activeSegment, e.target.value)}
              onSelect={handleTextSelect}
              className="min-h-[160px] resize-none text-base leading-relaxed"
              maxLength={THREADS_LIMITS.MAX_TEXT_LENGTH}
            />
            {/* Character count */}
            <div
              className={`absolute bottom-3 right-3 text-xs font-medium ${
                isOverLimit
                  ? "text-red-500"
                  : charsLeft <= 50
                    ? "text-amber-500"
                    : "text-surface-400"
              }`}
            >
              {charsLeft}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {segments.map((seg, idx) => (
              <div key={idx} className="relative rounded-lg border border-surface-200 p-3 dark:border-surface-700">
                <div className="mb-1 flex items-center justify-between">
                  <Badge variant="secondary" className="text-xs">{idx + 1}/{segments.length}</Badge>
                  {segments.length > 1 && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-5 w-5"
                      onClick={() => removeSegment(idx)}
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  )}
                </div>
                <Textarea
                  placeholder={`Segment ${idx + 1}...`}
                  value={seg}
                  onChange={(e) => updateSegment(idx, e.target.value)}
                  onSelect={(e) => {
                    if (idx === activeSegment) handleTextSelect(e)
                  }}
                  className="min-h-[80px] resize-none border-0 p-0 text-base leading-relaxed focus-visible:ring-0"
                  maxLength={THREADS_LIMITS.MAX_TEXT_LENGTH}
                />
                <div className="mt-1 text-right text-xs text-surface-400">
                  {500 - seg.length}
                </div>
              </div>
            ))}
            {segments.length < THREADS_LIMITS.MAX_THREAD_SEGMENTS && (
              <Button variant="outline" size="sm" className="w-full gap-1" onClick={addSegment}>
                <Send className="h-3 w-3" /> Add segment
              </Button>
            )}
          </div>
        )}

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          multiple
          className="hidden"
          onChange={handleFileChange}
        />

        {/* File preview */}
        {!isPoll && (selectedFiles.length > 0 || selectedLibraryAssets.length > 0) && (
          <div className="space-y-2">
            {totalMediaCount > 1 && (
              <p className="text-xs font-medium text-surface-500">
                Carousel order ({totalMediaCount} media) — use arrows to reorder
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {selectedFiles.map((file, index) => {
                const orderIndex = index + 1
                return (
                  <div key={`${file.name}-${index}`} className="group relative">
                    <div className="h-16 w-16 overflow-hidden rounded-lg border border-surface-200 dark:border-surface-700">
                      {file.type.startsWith("video/") ? (
                        <video src={URL.createObjectURL(file)} className="h-full w-full object-cover" />
                      ) : (
                        <Image src={URL.createObjectURL(file)} alt={file.name} width={64} height={64} unoptimized className="h-full w-full object-cover" />
                      )}
                    </div>
                    {totalMediaCount > 1 && (
                      <div className="absolute left-0 top-0 rounded-br-lg bg-black/60 px-1.5 py-0.5 text-xs font-medium text-white">
                        {orderIndex}/{totalMediaCount}
                      </div>
                    )}
                    <button
                      type="button"
                      className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white shadow-sm hover:bg-red-600"
                      onClick={() => removeFile(index)}
                    >
                      <X className="h-3 w-3" />
                    </button>
                    {totalMediaCount > 1 && (
                      <div className="mt-0.5 flex justify-center gap-0.5">
                        <button
                          type="button"
                          className="rounded bg-surface-100 p-0.5 text-surface-500 hover:bg-surface-200 disabled:opacity-30 dark:bg-surface-800 dark:text-surface-400 dark:hover:bg-surface-700"
                          onClick={() => moveFile(index, -1)}
                          disabled={orderIndex === 1}
                          aria-label="Move media earlier"
                        >
                          <ChevronLeft className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          className="rounded bg-surface-100 p-0.5 text-surface-500 hover:bg-surface-200 disabled:opacity-30 dark:bg-surface-800 dark:text-surface-400 dark:hover:bg-surface-700"
                          onClick={() => moveFile(index, 1)}
                          disabled={orderIndex === totalMediaCount}
                          aria-label="Move media later"
                        >
                          <ChevronRight className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
              {selectedLibraryAssets.map((asset, index) => {
                const orderIndex = selectedFiles.length + index + 1
                return (
                  <div key={asset.id} className="group relative">
                    <div className="h-16 w-16 overflow-hidden rounded-lg border border-surface-200 dark:border-surface-700">
                      {asset.mimeType.startsWith("video/") ? (
                        <div className="flex h-full items-center justify-center bg-surface-100 dark:bg-surface-800">
                          <Film className="h-6 w-6 text-surface-400" />
                        </div>
                      ) : (
                        <Image src={asset.url} alt={asset.alt ?? asset.originalName} width={64} height={64} unoptimized className="h-full w-full object-cover" />
                      )}
                    </div>
                    {totalMediaCount > 1 && (
                      <div className="absolute left-0 top-0 rounded-br-lg bg-black/60 px-1.5 py-0.5 text-xs font-medium text-white">
                        {orderIndex}/{totalMediaCount}
                      </div>
                    )}
                    <button
                      type="button"
                      className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white shadow-sm hover:bg-red-600"
                      onClick={() => removeLibraryAsset(asset.id)}
                    >
                      <X className="h-3 w-3" />
                    </button>
                    {totalMediaCount > 1 && (
                      <div className="mt-0.5 flex justify-center gap-0.5">
                        <button
                          type="button"
                          className="rounded bg-surface-100 p-0.5 text-surface-500 hover:bg-surface-200 disabled:opacity-30 dark:bg-surface-800 dark:text-surface-400 dark:hover:bg-surface-700"
                          onClick={() => moveLibraryAsset(index, -1)}
                          disabled={orderIndex === 1}
                          aria-label="Move media earlier"
                        >
                          <ChevronLeft className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          className="rounded bg-surface-100 p-0.5 text-surface-500 hover:bg-surface-200 disabled:opacity-30 dark:bg-surface-800 dark:text-surface-400 dark:hover:bg-surface-700"
                          onClick={() => moveLibraryAsset(index, 1)}
                          disabled={orderIndex === totalMediaCount}
                          aria-label="Move media later"
                        >
                          <ChevronRight className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* GIF preview */}
        {selectedGif && (
          <div className="flex items-center gap-2 rounded-lg border border-surface-200 p-2 dark:border-surface-700">
            {selectedGif.previewUrl ? (
              <Image src={selectedGif.previewUrl} alt={selectedGif.title || selectedGif.gif_id} width={64} height={64} unoptimized className="h-12 w-12 rounded object-cover" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded bg-surface-100 dark:bg-surface-800">
                <Clapperboard className="h-5 w-5 text-surface-400" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium">GIF via GIPHY</p>
              <p className="truncate text-xs text-surface-400">{selectedGif.title || selectedGif.gif_id}</p>
            </div>
            <Button variant="ghost" size="icon" className="ml-auto h-5 w-5" type="button" onClick={() => setSelectedGif(null)}>
              <X className="h-3 w-3" />
            </Button>
          </div>
        )}

        {/* Formatting toolbar */}
        <div className="flex items-center gap-1 text-surface-400">
          <Button variant="ghost" size="icon" className="h-8 w-8" type="button" onClick={() => handleToolbarAction("image")} disabled={isPoll}>
            <ImageIcon className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Dialog open={showGifPicker} onOpenChange={setShowGifPicker}>
            <DialogTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8" type="button" onClick={handleOpenGifPicker} disabled={isPoll}>
                <Clapperboard className="h-4 w-4" />
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>Pick a GIF</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
                  <Input
                    placeholder="Search GIFs (empty = trending)..."
                    value={gifQuery}
                    onChange={(e) => {
                      setGifQuery(e.target.value)
                      fetchGiphyGifs(e.target.value)
                    }}
                    className="pl-9"
                  />
                </div>
                {gifLoading ? (
                  <div className="grid grid-cols-4 gap-3">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <Skeleton key={i} className="aspect-square w-full rounded-lg" />
                    ))}
                  </div>
                ) : (
                  <div className="grid max-h-72 grid-cols-4 gap-3 overflow-y-auto">
                    {gifResults.map((gif) => (
                      <button
                        key={gif.id}
                        type="button"
                        onClick={() => selectGif(gif)}
                        className="group relative overflow-hidden rounded-lg border border-surface-200 transition-colors hover:border-primary-500 dark:border-surface-700"
                      >
                        {gif.previewUrl ? (
                          <Image
                            src={gif.previewUrl}
                            alt={gif.title || gif.id}
                            width={200}
                            height={200}
                            unoptimized
                            className="aspect-square w-full object-cover"
                          />
                        ) : (
                          <div className="flex aspect-square items-center justify-center bg-surface-100 dark:bg-surface-800">
                            <Clapperboard className="h-6 w-6 text-surface-400" />
                          </div>
                        )}
                      </button>
                    ))}
                    {!gifLoading && gifResults.length === 0 && (
                      <p className="col-span-4 py-8 text-center text-sm text-surface-400">
                        No GIFs found. Try a different search.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </DialogContent>
          </Dialog>
          <Dialog open={showLibrary} onOpenChange={setShowLibrary}>
            <DialogTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8" type="button" onClick={handleOpenLibrary} disabled={isPoll}>
                <Search className="h-4 w-4" />
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>Media Library</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
                  <Input
                    placeholder="Search media..."
                    value={librarySearch}
                    onChange={(e) => setLibrarySearch(e.target.value)}
                    className="pl-9"
                  />
                </div>
                {libraryLoading ? (
                  <div className="grid grid-cols-4 gap-3">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <Skeleton key={i} className="aspect-square w-full rounded-lg" />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-3 max-h-72 overflow-y-auto">
                    {libraryAssets
                      .filter(
                        (m) =>
                          m.originalName.toLowerCase().includes(librarySearch.toLowerCase()) ||
                          (m.alt?.toLowerCase().includes(librarySearch.toLowerCase()) ?? false),
                      )
                      .map((asset) => {
                        const isSelected = selectedLibraryAssets.some((a) => a.id === asset.id)
                        return (
                          <button
                            key={asset.id}
                            type="button"
                            onClick={() => toggleLibraryAsset(asset)}
                            className={`relative aspect-square overflow-hidden rounded-lg border-2 transition-colors ${
                              isSelected ? "border-primary-500" : "border-surface-200 dark:border-surface-700"
                            }`}
                          >
                            <div className="flex h-full items-center justify-center bg-surface-100 dark:bg-surface-800">
                              {asset.mimeType.startsWith("video/") ? (
                                <Film className="h-6 w-6 text-surface-400" />
                              ) : (
                                <ImageIcon className="h-6 w-6 text-surface-400" />
                              )}
                            </div>
                            {isSelected && (
                              <div className="absolute inset-0 flex items-center justify-center bg-primary-500/30">
                                <div className="h-5 w-5 rounded-full bg-primary-500 text-white flex items-center justify-center text-xs">
                                  ✓
                                </div>
                              </div>
                            )}
                          </button>
                        )
                      })}
                  </div>
                )}
                {selectedLibraryAssets.length > 0 && (
                  <p className="text-xs text-surface-500">
                    {selectedLibraryAssets.length} media selected
                  </p>
                )}
              </div>
            </DialogContent>
          </Dialog>
          <Button variant="ghost" size="icon" className="h-8 w-8" type="button" onClick={() => handleToolbarAction("mention")}>
            <AtSign className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" type="button" onClick={() => handleToolbarAction("hashtag")}>
            <Hash className="h-4 w-4" />
          </Button>
           <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8" type="button" disabled={isPoll}>
                <Smile className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0" align="start" sideOffset={4}>
              <Picker
                data={data}
                onEmojiSelect={(emoji: { native: string }) => insertEmoji(emoji.native)}
                theme="auto"
                locale="id"
                previewPosition="none"
                skinTonePosition="none"
                searchPosition="sticky"
                navPosition="top"
              />
            </PopoverContent>
          </Popover>
            <Button
              variant={isPoll ? "default" : "ghost"}
              size="icon"
              className="h-8 w-8"
              type="button"
              onClick={togglePollMode}
            >
              <BarChart2 className="h-4 w-4" />
            </Button>
            <Button
              variant={isThread ? "default" : "ghost"}
              size="icon"
              className="h-8 w-8"
              type="button"
              onClick={addSegment}
              disabled={segments.length >= THREADS_LIMITS.MAX_THREAD_SEGMENTS || isPoll}
            >
              <Send className="h-4 w-4" />
            </Button>
            <Button
              variant={spoilerEntities.length > 0 ? "default" : "ghost"}
              size="icon"
              className="h-8 w-8"
              type="button"
              onClick={markSpoiler}
              disabled={!selectedSpoilerRange}
              title="Mark selected text as spoiler"
            >
              <EyeOff className="h-4 w-4" />
            </Button>
           <div className="ml-auto">
            <Badge variant={isOverLimit ? "destructive" : "secondary"}>
              {activeText.length}/{charLimit}
            </Badge>
          </div>
        </div>

        <Separator />

        {/* Schedule Picker */}
        <div className="flex items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="gap-2 text-xs"
              >
                <CalendarClock className="h-3.5 w-3.5" />
                {selectedDate
                  ? `${formatDate(selectedDate)}${
                      selectedTime ? ` at ${selectedTime}` : ""
                    }`
                  : "Schedule"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[280px] p-0" align="start">
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={setSelectedDate}
                initialFocus
              />
              <div className="border-t border-surface-200 p-3 dark:border-surface-800">
                <label className="mb-1.5 block text-xs font-medium text-surface-500">
                  Time
                </label>
                <input
                  type="time"
                  value={selectedTime}
                  onChange={(e) => setSelectedTime(e.target.value)}
                  className="w-full rounded-md border border-surface-300 bg-transparent px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 dark:border-surface-700"
                />
              </div>
            </PopoverContent>
          </Popover>

          {selectedDate && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => {
                setSelectedDate(undefined)
                setSelectedTime("")
              }}
            >
              <X className="h-3 w-3" />
            </Button>
          )}
        </div>
      </CardContent>

      <CardFooter className="flex items-center justify-between gap-2 border-t border-surface-200 pt-4 dark:border-surface-800">
        <p className="text-xs text-surface-400">
          Press <kbd className="rounded border border-surface-300 bg-surface-100 px-1.5 py-0.5 font-mono text-[10px] dark:border-surface-700 dark:bg-surface-800">⌘</kbd> + <kbd className="rounded border border-surface-300 bg-surface-100 px-1.5 py-0.5 font-mono text-[10px] dark:border-surface-700 dark:bg-surface-800">Enter</kbd> to post
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!canSchedule || publishing}
            onClick={handleSchedule}
          >
            {publishing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CalendarClock className="h-4 w-4" />
            )}
            Schedule
          </Button>
          <Button
            size="sm"
            disabled={!canPublish || publishing}
            onClick={handlePublishNow}
            className="gap-2"
          >
            {publishing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Publish Now
          </Button>
        </div>
      </CardFooter>
    </Card>
  )
}
