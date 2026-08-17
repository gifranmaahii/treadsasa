/**
 * Heuristic mapping timezone/geo audience → default posting slots (HH:mm).
 * Ini BEST-EFFORT komunitas, bukan jaminan Meta — Threads tidak expose
 * country targeting organik seperti Ads. Hanya dipakai saat user tidak
 * mengisi `preferredTimes` sendiri.
 */

export interface DefaultSlots {
  timezone: string
  slots: string[]
  note: string
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

export function isValidTime(slot: string): boolean {
  return HHMM.test(slot)
}

export function defaultTimeSlots(input: {
  timezone?: string
  geo?: string
}): DefaultSlots {
  const tz = (input.timezone || '').toLowerCase().trim()
  const geo = (input.geo || '').toLowerCase().trim()
  const originalTz = (input.timezone || '').trim()

  const isIndonesia =
    geo.includes('indonesia') ||
    tz.includes('jakarta') ||
    tz.includes('wib') ||
    tz.startsWith('asia/jakarta')

  if (isIndonesia) {
    return {
      timezone: originalTz || 'Asia/Jakarta',
      slots: ['07:30', '12:00', '19:30'],
      note: 'Jam aktif umum pengguna Indonesia (WIB): pagi, siang, malam.',
    }
  }

  const isUS =
    tz.startsWith('america/') ||
    geo.includes('united states') ||
    geo.includes('usa') ||
    geo.includes('america') ||
    geo.includes('us')

  if (isUS) {
    return {
      timezone: originalTz || 'America/New_York',
      slots: ['08:00', '12:30', '19:00'],
      note: 'Jam aktif umum pengguna US (local time): pagi, lunch, prime evening.',
    }
  }

  return {
    timezone: originalTz || 'Asia/Jakarta',
    slots: ['08:00', '12:00', '20:00'],
    note: 'Default slots — sesuaikan dengan audience Anda.',
  }
}

/** Menit dari sekarang (dalam tz) sampai slot HH:mm berikutnya (24h rollover). */
export function minutesUntilSlot(now: Date, tz: string, slot: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now)

  const hh = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24
  const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? '0')

  const [sh, sm] = slot.split(':').map(Number)
  const nowMin = hh * 60 + mm
  const slotMin = sh * 60 + sm
  const diff = slotMin - nowMin
  return diff <= 0 ? diff + 24 * 60 : diff
}

/** nextRunAt = slot terdekat berikutnya dari daftar preferredTimes (dalam tz). */
export function nextRunAt(
  preferredTimes: string[],
  timezone: string,
  now: Date = new Date(),
): Date | null {
  const valid = preferredTimes.filter(isValidTime)
  if (valid.length === 0) return null
  const best = valid.reduce((acc, slot) => {
    const minutes = minutesUntilSlot(now, timezone, slot)
    return minutes < acc.minutes ? { slot, minutes } : acc
  }, { slot: valid[0], minutes: Number.MAX_SAFE_INTEGER })
  return new Date(now.getTime() + best.minutes * 60_000)
}

export interface SlotRun {
  slot: string
  runAt: Date
  index: number
  dateKey: string
}

export interface HorizonSlot {
  slot: string
  runAt: Date
  dateKey: string
  index: number
}

/** Offset ms antara UTC dan timezone pada suatu instant (timur positif). */
function tzOffsetMs(timezone: string, at: Date): number {  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at)
  const v: Record<string, string> = {}
  for (const p of parts) v[p.type] = p.value
  const asUTC = Date.UTC(
    Number(v.year),
    Number(v.month) - 1,
    Number(v.day),
    Number(v.hour) % 24,
    Number(v.minute),
    Number(v.second),
  )
  return asUTC - at.getTime()
}

/**
 * Daftar slot nyata (runAt dalam tz) untuk horizon `days` hari ke depan:
 * hari ini..+days-1, skip slot yang sudah lewat. Dipakai pre-generate post
 * AI agar langsung tampil di Calendar (best practice queue-based scheduling).
 */
export function slotsInHorizon(
  preferredTimes: string[],
  timezone: string,
  days: number,
  now: Date = new Date(),
): HorizonSlot[] {
  const times = preferredTimes.filter(isValidTime)
  if (times.length === 0) return []

  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })

  // Midnight hari ini dalam tz (refine 2x untuk DST)
  const [y0, m0, d0] = dateFmt.format(now).split('-').map(Number)
  const guess = Date.UTC(y0, m0 - 1, d0)
  const midnightToday = guess - tzOffsetMs(timezone, new Date(guess - tzOffsetMs(timezone, new Date(guess))))

  const result: HorizonSlot[] = []
  for (let d = 0; d < days; d++) {
    const midnight = midnightToday + d * 86_400_000
    for (const slot of times) {
      const [sh, sm] = slot.split(':').map(Number)
      const runAt = new Date(midnight + (sh * 60 + sm) * 60_000)
      if (runAt.getTime() <= now.getTime()) continue // skip slot yang sudah lewat
      result.push({
        slot,
        runAt,
        dateKey: dateFmt.format(runAt),
        index: result.length,
      })
    }
  }
  return result
}

/**
 * Daftar slot berikutnya (next occurrence per HH:mm) + dateKey tz untuk jobId
 * stabil `ai-auto-${accountId}-${dateKey}-${index}` (anti double-job).
 */
export function nextSlotRuns(
  preferredTimes: string[],
  timezone: string,
  now: Date = new Date(),
): SlotRun[] {
  const valid = preferredTimes.filter(isValidTime)
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  return valid.map((slot, index) => {
    const minutes = minutesUntilSlot(now, timezone, slot)
    const runAt = new Date(now.getTime() + minutes * 60_000)
    return {
      slot,
      runAt,
      index,
      dateKey: dateFmt.format(runAt), // YYYY-MM-DD
    }
  })
}

/**
 * Ms dari `now` sampai tengah malam besok dalam timezone (refine 2x utk DST).
 * Dipakai self-scheduling refill harian (delay BullMQ).
 */
export function msUntilNextMidnight(timezone: string, now: Date = new Date()): number {
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const [y0, m0, d0] = dateFmt.format(now).split('-').map(Number)
  const guess = Date.UTC(y0, m0 - 1, d0)
  const midnightToday =
    guess - tzOffsetMs(timezone, new Date(guess - tzOffsetMs(timezone, new Date(guess))))
  return Math.max(0, midnightToday + 86_400_000 - now.getTime())
}

/**
 * Cek apakah slotTime (ISO) cocok dgn salah satu HH:mm di preferredTimes, dalam tz.
 * Dipakai run-slot utk re-validasi job terhadap konfigurasi TERBARU (anti job zombie/obsolete
 * ketika user mengubah jadwal setelah job dijadwalkan). preferredTimes kosong → true (jangan blokir).
 */
export function isSlotInPreferredTimes(
  slotTime: Date | string,
  timezone: string,
  preferredTimes: string[],
): boolean {
  const valid = preferredTimes.filter(isValidTime)
  if (valid.length === 0) return true
  const date = new Date(slotTime)
  const hhmm = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date)
  return valid.includes(hhmm)
}
