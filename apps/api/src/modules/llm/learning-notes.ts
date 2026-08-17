/**
 * Helper learningNotes (persona): potong teks di batas karakter TANPA memotong
 * tengah kata/kalimat (anti "…di tengah kalimat" ala slice(-2000) lama).
 */
export function clipToCharLimit(text: string, limit: number): string {
  const trimmed = (text ?? '').trim()
  if (trimmed.length <= limit) return trimmed
  const cut = trimmed.slice(0, limit)
  const lastSpace = cut.lastIndexOf(' ')
  // Jangan potong terlalu agresif: gunakan batas spasi hanya bila ≥80% dari limit.
  return (lastSpace > limit * 0.8 ? cut.slice(0, lastSpace) : cut).trimEnd()
}
