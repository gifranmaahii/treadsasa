export interface MediaItem {
  id: string
  filename: string
  originalName: string
  mimeType: string
  size: number
  url: string
  thumbnailUrl?: string
  width?: number
  height?: number
  alt?: string
  createdAt: string
}

export interface MediaUploadResponse {
  id: string
  url: string
  thumbnailUrl?: string
  mimeType: string
  size: number
}
