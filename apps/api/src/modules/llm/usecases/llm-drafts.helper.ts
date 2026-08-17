import type { LLMRequest, LLMResponse } from '../llm.client'
import { LLMClientPort } from '../adapters'
import { normalizeDraft, validateDraft } from '../draft'

/** Error domain use case — dipetakan controller ke HTTP status. */
export class UseCaseError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message)
    this.name = 'UseCaseError'
  }
}

/** Parsing output LLM → draft bersih: JSON array/object, fallback separator `---`, + checker (prompt-echo/artefak/<10 kata/>500). */
export function parseDrafts(content: string): string[] {
  const rawParts: string[] = []
  try {
    const parsed = JSON.parse(content)
    if (Array.isArray(parsed)) {
      rawParts.push(...parsed.map((d: string) => String(d)).filter(Boolean))
    } else if (parsed && typeof parsed === 'object') {
      for (const key of ['post', 'text', 'draft', 'posts', 'drafts']) {
        const v = (parsed as Record<string, unknown>)[key]
        if (typeof v === 'string') rawParts.push(v)
        else if (Array.isArray(v)) rawParts.push(...v.map((x) => String(x)))
      }
    }
  } catch {
    // bukan JSON — lanjut split separator
  }
  if (rawParts.length === 0) {
    rawParts.push(...content.split(/---+/))
  }

  // Checker (parity worker/service lama): normalisasi + validasi tiap bagian; buang yang cacat.
  return rawParts
    .map((p) => normalizeDraft(p))
    .map((t) => {
      const check = validateDraft(t)
      return check.ok ? (check.text as string) : null
    })
    .filter((t): t is string => t !== null)
}

/** Generate + validasi draft dgn retry (format invalid → instruksi perbaikan, maks 3 attempt). */
export async function generateValidatedDrafts(
  llm: LLMClientPort,
  messages: LLMRequest['messages'],
  opts: { temperature: number; maxTokens: number; failMessage: string },
): Promise<{ response: LLMResponse; drafts: string[] }> {
  let currentMessages = messages
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await llm.generate({
      messages: currentMessages,
      temperature: attempt === 0 ? opts.temperature : 0.5,
      maxTokens: opts.maxTokens,
    })
    const drafts = parseDrafts(response.content)
    if (drafts.length > 0) return { response, drafts }
    if (attempt >= 2) break
    currentMessages = [
      ...messages,
      { role: 'assistant', content: response.content },
      {
        role: 'user',
        content:
          'Format tidak valid — output tidak mengandung post yang layak (min 10 kata, tanpa instruksi/label/JSON). Output ONLY the post text, baris pertama adalah post-nya. Tulis ulang sekarang.',
      },
    ]
  }
  throw new UseCaseError(503, opts.failMessage)
}
