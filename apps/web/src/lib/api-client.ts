import axios from "axios"
import type { Persona, PersonaDraft, AutomationConfig, TrendingStatus } from "@/types"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"

/** Session JWT for API Authorization header (set from SessionProvider). */
let accessToken: string | null = null

export function setApiAccessToken(token: string | null | undefined) {
  accessToken = token ?? null
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
  headers: {
    "Content-Type": "application/json",
  },
})

apiClient.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`
  }
  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    // Redirect 401 hanya saat token SEMPAT ter-set tapi ditolak (expired/invalid).
    // Saat accessToken masih null (session loading di awal mount), jangan redirect —
    // itu race fetch-before-session, bukan sesi hilang (mis. /media saat refresh).
    if (error.response?.status === 401 && typeof window !== "undefined" && accessToken) {
      const path = window.location.pathname
      if (!path.startsWith("/settings") && !path.startsWith("/api/auth/threads/callback")) {
        window.location.href = "/login"
      }
    }
    return Promise.reject(error)
  },
)

// ────────────────────────────
// API Helper Functions
// ────────────────────────────

export async function fetchAccounts() {
  const res = await apiClient.get("/accounts")
  return res.data
}

export async function fetchDashboardOverview(accountId?: string, period = "7d") {
  const params: Record<string, string> = { period }
  if (accountId) params.accountId = accountId
  const res = await apiClient.get(`/analytics/overview`, { params })
  return res.data
}

export async function fetchPosts(accountId?: string, params?: Record<string, unknown>) {
  const queryParams = { ...params }
  if (accountId) queryParams.accountId = accountId
  const res = await apiClient.get("/posts", {
    params: queryParams,
  })
  return res.data
}

export async function createPost(data: {
  accountId: string
  text: string
  mediaIds?: string[]
  status?: "DRAFT" | "SCHEDULED"
  scheduledAt?: string
  topicTag?: string
  locationId?: string
  locationName?: string
  pollOptions?: string[]
  textEntities?: Array<{ offset: number; length: number; entityType: string }>
  gifAttachment?: { gif_id: string; provider: string; previewUrl?: string; title?: string }
  threadId?: string
  threadIndex?: number
}) {
  const res = await apiClient.post("/posts", data)
  return res.data
}

export async function publishPost(postId: string) {
  const res = await apiClient.post(`/posts/${postId}/publish`)
  return res.data
}

export async function schedulePost(postId: string, scheduledAt: string) {
  const res = await apiClient.post(`/posts/${postId}/schedule`, { scheduledAt })
  return res.data
}

export async function deletePost(postId: string) {
  const res = await apiClient.delete(`/posts/${postId}`)
  return res.data
}

export async function updatePost(postId: string, data: { text: string }) {
  const res = await apiClient.patch(`/posts/${postId}`, data)
  return res.data
}

export async function generateLLMDrafts(data: {
  topic: string
  tone: string
  length: string
  accountId?: string
}) {
  const res = await apiClient.post("/llm/generate", data)
  return res.data
}

export async function fetchPersonas(accountId?: string) {
  const params = accountId ? { accountId } : undefined
  const res = await apiClient.get("/llm/persona", { params })
  return res.data as Persona[]
}

export async function savePersona(data: {
  id?: string
  displayName: string
  personaType?: string
  niche?: string
  voiceStyle?: string
  bio?: string
  language?: string
  targetAudience?: Record<string, unknown>
  accountId?: string
  learningNotes?: string
  goals?: string[]
  links?: { title: string; url?: string; type?: string }[]
  trendNote?: Record<string, unknown> | null
  trendTtlDays?: number
}) {
  const { id, ...body } = data
  const res = id
    ? await apiClient.patch(`/llm/persona/${id}`, body)
    : await apiClient.post("/llm/persona", body)
  return res.data as Persona
}

export async function fetchPersonaImageStock(personaId: string) {
  const res = await apiClient.get(`/llm/persona/${personaId}/image-stock`)
  return res.data as { total: number; locked: number; available: number }
}

export async function deletePersona(id: string) {  const res = await apiClient.delete(`/llm/persona/${id}`)
  return res.data
}

export async function generatePersonaDrafts(data: {
  personaId: string
  count?: number
  topic?: string
}) {
  const res = await apiClient.post("/llm/generate-persona", data)
  return res.data as {
    persona: { id: string; displayName: string; personaType: string }
    drafts: PersonaDraft[]
    usage?: {
      model: string
      tokensIn: number
      tokensOut: number
      durationMs: number
    }
  }
}

export async function humanizeDraft(text: string) {
  const res = await apiClient.post("/llm/humanize", { text })
  return res.data as { original: string; humanized: string }
}

export async function fetchAutomation(accountId: string) {
  const res = await apiClient.get("/llm/automation", { params: { accountId } })
  return res.data as AutomationConfig
}

export async function getTrending(personaId: string) {
  const res = await apiClient.get("/llm/trending", { params: { personaId } })
  return res.data as TrendingStatus
}

export async function refreshTrending(personaId: string) {
  const res = await apiClient.post("/llm/trending/refresh", { personaId })
  return res.data as { queued: boolean; personaId: string }
}

export async function upsertAutomation(data: {
  accountId: string
  enabled?: boolean
  postsPerDay?: number
  ctaRate?: number
  bioRate?: number
  withImages?: boolean
  preferredTimes?: string[]
  timezone?: string
  personaId?: string
}) {
  const res = await apiClient.put("/llm/automation", data)
  return res.data as AutomationConfig
}

export async function analyzeReference(data: {
  type: "markdown" | "csv" | "url"
  content?: string
  url?: string
  accountId?: string
  personaId?: string
}) {
  // Async (anti-timeout): POST enqueue → polling GET sampai done/failed.
  // Analisis butuh 90–120s (scrape Apify + LLM); sync lama kena timeout FE 30s.
  const res = await apiClient.post("/llm/analyze-reference", data, { timeout: 180_000 })
  const { jobId } = res.data as { jobId: string }
  const result = await pollLlmJob<{
    id: string
    sourceType: string
    strengths: string[]
    recommendations: string[]
    analysis: string
    appliedToPersona: boolean
  }>(`/llm/analyze-reference/${jobId}`)
  return result
}

export async function analyzeTrend(content: string) {
  const res = await apiClient.post("/llm/analyze-trend", { content })
  return res.data as { name: string; mechanics: string[]; examples: string[] }
}

async function pollLlmJob<T>(url: string, timeoutMs = 300_000): Promise<T> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const res = await apiClient.get(url, { timeout: 30_000 })
    const body = res.data as { status: string; error?: string; result?: T }
    if (body.status === "done" && body.result) return body.result
    if (body.status === "failed") {
      throw apiError(body.error || "Analisis gagal. Silakan coba lagi nanti.")
    }
    await new Promise((r) => setTimeout(r, 2500))
  }
  throw apiError("Analisis terlalu lama. Silakan coba lagi.")
}

/** Bentuk error seperti axios error dengan response.data.message (dibaca komponen). */
function apiError(message: string) {
  const err = new Error(message) as Error & {
    response?: { data?: { message?: string; error?: { message?: string } } }
  }
  err.response = { data: { message } }
  return err
}

export async function fetchMedia(params?: { search?: string; page?: number; limit?: number; personaId?: string }) {
  const res = await apiClient.get("/media", { params })
  return res.data
}

export async function updateMedia(
  mediaId: string,
  dto: { title?: string; description?: string; personaId?: string | null },
) {
  const res = await apiClient.patch(`/media/${mediaId}`, dto)
  return res.data
}

export async function searchLocation(query: string) {
  const res = await apiClient.get("/threads/location-search", { params: { q: query } })
  return res.data.data || []
}

export async function uploadMedia(file: File) {
  const formData = new FormData()
  formData.append("file", file)
  const res = await apiClient.post("/media/upload", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  })
  return res.data
}

export async function cancelSchedule(scheduledId: string) {
  const res = await apiClient.delete(`/schedule/${scheduledId}`)
  return res.data
}

export async function rescheduleSchedule(scheduledId: string, scheduledAt: string) {
  const res = await apiClient.patch(`/schedule/${scheduledId}`, { scheduledAt })
  return res.data
}

export async function publishNowSchedule(scheduledId: string) {
  const res = await apiClient.post(`/schedule/${scheduledId}/publish-now`)
  return res.data
}

export async function deleteMedia(mediaId: string) {
  const res = await apiClient.delete(`/media/${mediaId}`)
  return res.data
}

export async function fetchSchedule(
  accountId: string | undefined,
  startDate: string,
  endDate: string,
  status?: string,
) {
  const params: Record<string, string> = { startDate, endDate }
  if (accountId) params.accountId = accountId
  if (status) params.status = status
  const res = await apiClient.get("/schedule", { params })
  return res.data
}

export async function linkAccount(data: {
  accessToken: string
  threadsId: string
  refreshToken?: string
  expiresAt?: number
  username?: string
  name?: string
  image?: string
}) {
  const res = await apiClient.post("/auth/threads/link", data)
  return res.data
}

export async function fetchUserPreferences() {
  const res = await apiClient.get("/auth/session")
  return res.data
}

export async function updateUserPreferences(data: Record<string, unknown>) {
  const res = await apiClient.patch("/accounts/preferences", data)
  return res.data
}

export async function deleteAccount(accountId: string) {
  const res = await apiClient.delete(`/accounts/${accountId}`)
  return res.data
}

export async function exportCsv(accountId?: string) {
  const res = await apiClient.get("/export/csv", {
    params: accountId ? { accountId } : undefined,
    responseType: "blob",
  })
  return res.data as Blob
}

export async function fetchWebhookEvents(params?: {
  page?: number
  limit?: number
  processed?: boolean
}) {
  const res = await apiClient.get("/webhooks/events", { params })
  return res.data as {
    data: Array<{
      id: string
      eventType: string
      body: Record<string, unknown>
      processed: boolean
      createdAt: string
      account?: {
        id: string
        threadsUsername: string
        threadsName: string
      }
    }>
    meta: {
      page: number
      limit: number
      total: number
      totalPages: number
    }
  }
}

export async function analyzeThreadsProfile(url: string, accountId?: string) {
  const res = await apiClient.post(
    "/llm/analyze-threads-profile",
    { url, ...(accountId ? { accountId } : {}) },
    { timeout: 180_000 },
  )
  const { jobId } = res.data as { jobId: string }
  return pollLlmJob<{
    persona: { id: string; displayName: string }
    username: string
    strengths: string[]
    recommendations: string[]
    analysis: string
  }>(`/llm/analyze-threads-profile/${jobId}`)
}
