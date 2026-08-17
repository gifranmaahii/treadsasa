/**
 * Parser seksi STRENGTHS / RECOMMENDATIONS dari output LLM.
 * Toleran terhadap variasi format: "STRENGTHS", "### STRENGTHS", "**STRENGTHS**",
 * "STRENGTHS:", "1. STRENGTHS"; bullet "S: ...", "- S: ...", "* S) ...", "S. ...", "1. R: ...",
 * atau bullet polos di dalam section.
 */
export function parseReferenceSections(analysis: string): {
  strengths: string[]
  recommendations: string[]
} {
  const lines = analysis.split('\n').map((l) => l.trim()).filter(Boolean)
  const strengths: string[] = []
  const recommendations: string[] = []
  let inStrengths = false
  let inRecommendations = false

  for (const line of lines) {
    // Header toleran
    const header = line.replace(/^[#*\-\d.\s]+/i, '').replace(/[#*:\s]+$/, '')
    if (/^strengths?$/i.test(header)) {
      inStrengths = true
      inRecommendations = false
      continue
    }
    if (/^recommendations?$/i.test(header)) {
      inRecommendations = true
      inStrengths = false
      continue
    }
    // Bullet toleran (opsional penanda list/nomor sebelum S:/R:)
    const sMatch = line.match(/^[-*•\d.)]*\s*S[:.\-)]\s*(.+)/i)
    const rMatch = line.match(/^[-*•\d.)]*\s*R[:.\-)]\s*(.+)/i)
    const bullet = line.replace(/^[-*•\d.)]*\s*/, '')
    // Strip prefix berulang (mis. "- R: R: teks")
    const clean = (t: string) => t.trim().replace(/^(S|R)[:.\-)]\s*/i, '').trim()
    const usable = (t: string): t is string => t.length > 2
    if (sMatch) {
      const t = clean(sMatch[1])
      if (usable(t)) strengths.push(t)
    } else if (rMatch) {
      const t = clean(rMatch[1])
      if (usable(t)) recommendations.push(t)
    } else if (inStrengths && bullet && usable(bullet)) strengths.push(bullet)
    else if (inRecommendations && bullet && usable(bullet)) recommendations.push(bullet)
  }

  return {
    strengths: strengths.slice(0, 6),
    recommendations: recommendations.slice(0, 6),
  }
}
