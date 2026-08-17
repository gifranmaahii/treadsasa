import { clipToCharLimit } from './learning-notes'

describe('clipToCharLimit', () => {
  it('returns text as-is bila di bawah limit', () => {
    expect(clipToCharLimit('hello world', 2000)).toBe('hello world')
  })

  it('memotong di batas kata (bukan tengah kalimat) saat melebihi limit', () => {
    const long = 'satu dua tiga empat lima enam tujuh delapan sembilan sepuluh'
    const clipped = clipToCharLimit(long, 20)
    expect(clipped.length).toBeLessThanOrEqual(20)
    // Tidak berakhir di tengah kata: karakter berikutnya di string asli = spasi (atau akhir string)
    const next = long[clipped.length]
    expect(next === ' ' || next === undefined).toBe(true)
  })

  it('tetap mengembalikan potongan bila tidak ada spasi dalam 80% limit (teks sangat panjang tanpa spasi)', () => {
    const noSpace = 'a'.repeat(5000)
    const clipped = clipToCharLimit(noSpace, 2000)
    expect(clipped.length).toBeLessThanOrEqual(2000)
  })

  it('trim whitespace', () => {
    expect(clipToCharLimit('  x  ', 2000)).toBe('x')
  })
})
