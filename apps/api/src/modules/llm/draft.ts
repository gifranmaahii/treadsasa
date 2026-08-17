/**
 * Checker & normalisasi draft hasil LLM (dipakai worker automation + llm.service).
 * Best practice: fail-closed — jangan pernah publish hasil garbage (prompt-echo,
 * terpotong, terlalu pendek, duplikat kemiripan).
 */

export const MAX_POST_LENGTH = 500
export const MIN_WORDS = 10

/** Penanda fragment instruksi/prompt yang bocor ke output model (prompt-echo). */
const PROMPT_ECHO_MARKERS = [
  'we need to generate',
  'we need to pick',
  'marketing goals',
  'pick max',
  'compelling topic',
  'format your response',
  'variations separated',
  'output only',
  'target audience',
  'best fit',
  'topic for today',
  'persona embodying',
  'threads content creator',
  'learning from past post performance',
  'topik & momentum terkini',
  'gunakan dengan bijak',
]

/** Label seperti "Variasi 1:", "Post 1", "**Draft 2**" yang kadang ikut ter-generate. */
const LABEL_RE = /^(?:variasi|post|draft|thread)\s*\d*\s*[:.)-]?\s*/i

export interface DraftCheck {
  ok: boolean
  text?: string
  reason?: string
}

/**
 * Normalisasi mentah → teks post bersih:
 * strip code-fence, JSON wrapper {"post": …}/array, label, markdown, kutip.
 */
export function normalizeDraft(raw: string): string {
  let s = raw.trim()
  if (!s) return ''

  // Code fence ```json / ```text / ```
  const fence = s.match(/^```(?:json|text|markdown)?\s*([\s\S]*?)```\s*$/i)
  if (fence) s = fence[1].trim()

  // JSON wrapper (string / array / object berisi post)
  try {
    const parsed = JSON.parse(s)
    if (typeof parsed === 'string') s = parsed.trim()
    else if (Array.isArray(parsed) && parsed.length > 0) {
      const first = parsed[0]
      s = typeof first === 'string' ? first.trim() : s
    } else if (parsed && typeof parsed === 'object') {
      for (const key of ['post', 'text', 'draft', 'posts', 'drafts']) {
        const v = (parsed as Record<string, unknown>)[key]
        if (typeof v === 'string') {
          s = v.trim()
          break
        }
        if (Array.isArray(v) && typeof v[0] === 'string') {
          s = v[0].trim()
          break
        }
      }
    }
  } catch {
    // bukan JSON — lanjut normalisasi teks
  }

  // Split separator "---" → ambil bagian pertama
  const parts = s
    .split(/---+/)
    .map((x) => x.trim())
    .filter((x) => x.length > 0)
  s = parts[0] ?? s

  // Strip markdown emphasis dulu, baru label ("**Variasi 1**", "Variasi 1:", "Post 1"),
  // lalu kutip pembuka/penutup
  s = s.replace(/^[*_~`\s]+|[*_~`\s]+$/g, '')
  s = s.replace(LABEL_RE, '')
  s = s.replace(/^[*_~`\s]+|[*_~`\s]+$/g, '')
  s = s.replace(/^["'«»]+|["'«»]+$/g, '')
  return s.trim()
}

/** Kemiripan token (overlap/max) antara dua teks — 0..1. */
export function similarity(a: string, b: string): number {
  const ta = new Set(a.toLowerCase().split(/\s+/).filter(Boolean))
  const tb = new Set(b.toLowerCase().split(/\s+/).filter(Boolean))
  if (ta.size === 0 && tb.size === 0) return 0
  const inter = [...ta].filter((w) => tb.has(w)).length
  return inter / Math.max(ta.size, tb.size)
}

export interface ValidateOptions {
  lastPost?: string
  similarThreshold?: number
}

/**
 * Validasi draft: panjang kata, limit karakter, prompt-echo, artefak JSON/markdown,
 * kemiripan berlebih vs post terakhir. Return `ok` + reason bila gagal.
 */
export function validateDraft(normalized: string, opts: ValidateOptions = {}): DraftCheck {
  const text = normalized
  if (!text) return { ok: false, reason: 'empty' }

  const words = text.split(/\s+/).filter(Boolean)
  if (words.length < MIN_WORDS) {
    return { ok: false, reason: `too_short_${words.length}w` }
  }
  if (text.length > MAX_POST_LENGTH) {
    return { ok: false, reason: 'too_long' }
  }

  const lower = text.toLowerCase()
  const echoHits = PROMPT_ECHO_MARKERS.filter((m) => lower.includes(m))
  if (echoHits.length >= 2) {
    return { ok: false, reason: `prompt_echo:${echoHits.slice(0, 2).join(',')}` }
  }

  // Artefak JSON / markdown yang tersisa (konservatif: hanya pola yang jelas)
  if (/^\{\s*"/.test(text) || /^\[/.test(text) || text.includes('```') || text.includes('"post"')) {
    return { ok: false, reason: 'json_artifact' }
  }

  if (opts.lastPost) {
    const ratio = similarity(text, opts.lastPost)
    if (ratio > (opts.similarThreshold ?? 0.75)) {
      return { ok: false, reason: `too_similar_${ratio.toFixed(2)}` }
    }
  }

  return { ok: true, text }
}
