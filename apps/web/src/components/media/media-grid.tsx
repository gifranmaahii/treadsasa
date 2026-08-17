"use client"

import { useState, useEffect } from "react"
import { useSession } from "next-auth/react"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import type { MediaAsset } from "@/types"
import { Search, Trash2, Image as ImageIcon, Film } from "lucide-react"
import Image from "next/image"
import { formatDate, formatNumber } from "@/lib/utils"
import { toast } from "sonner"
import {
  fetchMedia,
  deleteMedia,
  updateMedia,
  fetchPersonas,
} from "@/lib/api-client"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { Persona } from "@/types"

interface MediaGridProps {
  loading?: boolean
}

export function MediaGrid({ loading: externalLoading }: MediaGridProps) {
  const [assets, setAssets] = useState<MediaAsset[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [selectedMedia, setSelectedMedia] = useState<MediaAsset | null>(null)
  const [personas, setPersonas] = useState<Persona[]>([])
  const [personaFilter, setPersonaFilter] = useState("all")
  const [editTitle, setEditTitle] = useState("")
  const [editDescription, setEditDescription] = useState("")
  const [editPersonaId, setEditPersonaId] = useState("none")
  const [saving, setSaving] = useState(false)
  const { status: sessionStatus } = useSession()

  // Personas utk filter folder & assign image ke persona
  useEffect(() => {
    if (sessionStatus === "loading") return
    fetchPersonas()
      .then((data) => setPersonas(Array.isArray(data) ? data : []))
      .catch(() => undefined)
  }, [sessionStatus])

  useEffect(() => {
    if (sessionStatus === "loading") return // tunggu session siap → token API ter-set (anti-race 401)
    let cancelled = false
    async function load() {
      setLoading(true)
      try {
        const data = await fetchMedia({
          ...(personaFilter !== "all" ? { personaId: personaFilter } : {}),
        })
        // fetchMedia mengembalikan { data: [...], meta } (paginated) — ambil list-nya
        const list = Array.isArray(data) ? data : (data?.data ?? [])
        if (!cancelled) {
          setAssets(Array.isArray(list) ? list : [])
        }
      } catch {
        if (!cancelled) setAssets([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [sessionStatus, personaFilter])

  const filteredMedia = assets.filter(
    (m) =>
      m.originalName.toLowerCase().includes(search.toLowerCase()) ||
      (m.alt?.toLowerCase().includes(search.toLowerCase()) ?? false),
  )

  const handleDelete = async (id: string) => {
    try {
      await deleteMedia(id)
      setAssets((prev) => prev.filter((m) => m.id !== id))
      toast.success("Media deleted")
    } catch {
      toast.error("Failed to delete media")
    }
  }

  const openEdit = (media: MediaAsset) => {
    setSelectedMedia(media)
    setEditTitle(media.title ?? "")
    setEditDescription(media.description ?? "")
    setEditPersonaId(media.personaId ?? "none")
  }

  const handleSave = async (id: string) => {
    setSaving(true)
    try {
      const updated = await updateMedia(id, {
        title: editTitle.trim() || undefined,
        description: editDescription.trim() || undefined,
        personaId: editPersonaId === "none" ? null : editPersonaId,
      })
      setAssets((prev) => prev.map((m) => (m.id === id ? { ...m, ...updated } : m)))
      setSelectedMedia(null)
      toast.success("Media updated")
    } catch {
      toast.error("Failed to update media")
    } finally {
      setSaving(false)
    }
  }

  if (loading || externalLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-full" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square w-full rounded-lg" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Search bar + filter folder persona */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
          <Input
            placeholder="Search media..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={personaFilter} onValueChange={setPersonaFilter}>
          <SelectTrigger className="w-full sm:w-56">
            <SelectValue placeholder="Semua folder" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua media</SelectItem>
            {personas.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                Folder: {p.displayName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Media grid */}
      {filteredMedia.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-16 text-center">
          <ImageIcon className="h-12 w-12 text-surface-300 dark:text-surface-600" />
          <p className="font-medium text-surface-500">No media found</p>
          <p className="text-sm text-surface-400">
            {search ? "Try a different search term" : "Upload your first media file"}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          {filteredMedia.map((media) => (
            <Dialog key={media.id}>
              <DialogTrigger asChild>
                <Card
                  className="group relative cursor-pointer overflow-hidden"
                  onClick={() => openEdit(media)}
                >
                  <div className="aspect-square bg-surface-100 dark:bg-surface-800 flex items-center justify-center relative">
                    {media.mimeType.startsWith("video/") ? (
                      <div className="flex flex-col items-center gap-2 text-surface-400">
                        <Film className="h-8 w-8" />
                        <span className="text-xs">Video</span>
                      </div>
                    ) : (
                      <Image
                        src={media.thumbnailUrl ?? media.url}
                        alt={media.alt ?? media.originalName}
                        fill
                        unoptimized
                        sizes="(min-width: 768px) 25vw, 50vw"
                        className="object-cover"
                      />
                    )}
                  </div>
                  <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/50 to-transparent opacity-0 transition-opacity group-hover:opacity-100">
                    <div className="p-3 text-white">
                      <p className="truncate text-xs font-medium">
                        {media.originalName}
                      </p>
                      <p className="text-[10px] opacity-80">
                        {formatNumber(media.size)}B
                      </p>
                    </div>
                  </div>
                </Card>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{media.originalName}</DialogTitle>
                  <DialogDescription>
                    Uploaded {formatDate(media.createdAt)} — atur title/deskripsi
                    & folder persona supaya dipakai auto-post
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div>
                    <label className="text-xs font-medium text-surface-600 dark:text-surface-300">
                      Title (untuk auto-post)
                    </label>
                    <Input
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="Mis. Produk sepatu running — edisi limited"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-surface-600 dark:text-surface-300">
                      Description
                    </label>
                    <Textarea
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      placeholder="Deskripsikan isi gambar — LLM menyesuaikan konten post dengan deskripsi ini"
                      rows={3}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-surface-600 dark:text-surface-300">
                      Folder persona
                    </label>
                    <Select value={editPersonaId} onValueChange={setEditPersonaId}>
                      <SelectTrigger className="mt-1 w-full">
                        <SelectValue placeholder="Tanpa folder" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Tanpa folder (library umum)</SelectItem>
                        {personas.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.displayName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" onClick={() => setSelectedMedia(null)}>
                      Batal
                    </Button>
                    <Button onClick={() => handleSave(media.id)} disabled={saving}>
                      {saving ? "Menyimpan..." : "Simpan"}
                    </Button>
                  </div>
                  <div className="aspect-video rounded-lg bg-surface-100 dark:bg-surface-800 flex items-center justify-center relative overflow-hidden">
                    {media.mimeType.startsWith("video/") ? (
                      <Film className="h-12 w-12 text-surface-400" />
                    ) : (
                      <Image
                        src={media.url}
                        alt={media.alt ?? media.originalName}
                        fill
                        unoptimized
                        sizes="(min-width: 768px) 50vw, 90vw"
                        className="object-contain"
                      />
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-xs text-surface-500">Type</p>
                      <p className="font-medium">{media.mimeType}</p>
                    </div>
                    <div>
                      <p className="text-xs text-surface-500">Size</p>
                      <p className="font-medium">
                        {formatNumber(media.size)}B
                      </p>
                    </div>
                    {media.width && media.height && (
                      <>
                        <div>
                          <p className="text-xs text-surface-500">Dimensions</p>
                          <p className="font-medium">
                            {media.width} × {media.height}
                          </p>
                        </div>
                      </>
                    )}
                    <div>
                      <p className="text-xs text-surface-500">Alt text</p>
                      <p className="font-medium">
                        {media.alt ?? "Not set"}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="destructive"
                    size="sm"
                    className="w-full gap-2"
                    onClick={() => handleDelete(media.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          ))}
        </div>
      )}
    </div>
  )
}
