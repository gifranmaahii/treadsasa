/** Round-robin index — pure & deterministik (ADR-0016). */
export function nextIndex(current: number, total: number): number {
  if (total <= 1) return 0
  return (current + 1) % total
}

/** App yang aktif: index % total dengan wrap (total=1 → 0). */
export function activeIndex(raw: number, total: number): number {
  if (total <= 0) return -1
  return ((raw % total) + total) % total
}
