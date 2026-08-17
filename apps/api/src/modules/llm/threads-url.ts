/**
 * Normalisasi URL/handle Threads — host-agnostik (threads.net DAN threads.com).
 * Kanonik Meta saat ini = threads.com (threads.net redirect 302 ke sana).
 * Pola: terima kedua host + www + @user, ekstrak username/postId konsisten.
 */

const HOST_RE = /threads\.(?:net|com)/i

/** Username dari URL penuh (@user, /user/post/...), @user, atau username polos. */
export function parseThreadsUsername(input: string): string | null {
  let s = input.trim()
  const urlMatch = s.match(new RegExp(`${HOST_RE.source}\\/@?([A-Za-z0-9_.]+)`))
  if (urlMatch) return urlMatch[1]
  s = s.replace(/^@/, '')
  if (/^[A-Za-z0-9_.]{1,30}$/.test(s)) return s
  return null
}

/** PostId dari permalink `/@user/post/{id}` atau `/@user/thread/{id}` (kedua host). */
export function parseThreadsPostId(url: string): string | null {
  const m = url.match(
    new RegExp(`${HOST_RE.source}\\/@?[A-Za-z0-9_.]+\\/(?:post|thread)\\/([A-Za-z0-9_-]+)`),
  )
  return m ? m[1] : null
}

/** Kanonik display: host → www.threads.com (return asli bila bukan URL threads). */
export function canonicalThreadsUrl(url: string): string {
  return url.replace(new RegExp(`(https?://)(www\\.)?${HOST_RE.source}`, 'i'), '$1www.threads.com')
}
