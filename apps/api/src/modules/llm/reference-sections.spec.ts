import { parseReferenceSections } from './reference-sections'

describe('parseReferenceSections', () => {
  it('parses plain STRENGTHS / RECOMMENDATIONS headers with S:/R: bullets', () => {
    const out = parseReferenceSections(`Analysis...
STRENGTHS
S: Pakai pengalaman pribadi
S: Ajakan diskusi
RECOMMENDATIONS
R: Fokus pada tanya jawab`)
    expect(out.strengths).toEqual(['Pakai pengalaman pribadi', 'Ajakan diskusi'])
    expect(out.recommendations).toEqual(['Fokus pada tanya jawab'])
  })

  it('tolerates markdown headers (### / **) and bullet markers', () => {
    const out = parseReferenceSections(`### STRENGTHS
- S: Hook percakapan
* S) Topik relatable
**RECOMMENDATIONS**
1. R: Batasi kritik platform
- R: Tanya jawab produk`)
    expect(out.strengths).toEqual(['Hook percakapan', 'Topik relatable'])
    expect(out.recommendations).toEqual(['Batasi kritik platform', 'Tanya jawab produk'])
  })

  it('tolerates numbered bullets before R:', () => {
    const out = parseReferenceSections(`STRENGTHS
1. S: Konsisten
RECOMMENDATIONS
2. R: Gunakan ajakan diskusi`)
    expect(out.strengths).toEqual(['Konsisten'])
    expect(out.recommendations).toEqual(['Gunakan ajakan diskusi'])
  })

  it('strips repeated S:/R: prefix (e.g. "- R: R: teks")', () => {
    const out = parseReferenceSections(`STRENGTHS
- S: S: Hook percakapan
RECOMMENDATIONS
- R: R: Tanya jawab`)
    expect(out.strengths).toEqual(['Hook percakapan'])
    expect(out.recommendations).toEqual(['Tanya jawab'])
  })

  it('falls back to plain bullets inside a section', () => {
    const out = parseReferenceSections(`### STRENGTHS
- Pengalaman pribadi yang relatable
- Nada santai
RECOMMENDATIONS
- Jangan menyerang platform lain`)
    expect(out.strengths).toEqual(['Pengalaman pribadi yang relatable', 'Nada santai'])
    expect(out.recommendations).toEqual(['Jangan menyerang platform lain'])
  })

  it('caps at 6 items per section', () => {
    const lines: string[] = ['STRENGTHS']
    for (let i = 1; i <= 9; i++) lines.push(`S: item ${i}`)
    const out = parseReferenceSections(lines.join('\n'))
    expect(out.strengths).toHaveLength(6)
  })

  it('returns empty arrays for unrelated text', () => {
    const out = parseReferenceSections('Tidak ada referensi yang jelas.')
    expect(out.strengths).toEqual([])
    expect(out.recommendations).toEqual([])
  })
})
