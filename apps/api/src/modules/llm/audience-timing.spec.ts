import {
  defaultTimeSlots,
  isValidTime,
  minutesUntilSlot,
  nextRunAt,
  slotsInHorizon,
  isSlotInPreferredTimes,
} from './audience-timing'

describe('audience-timing (heuristic, no Meta call)', () => {
  it('returns WIB slots for Indonesian geo/timezone', () => {
    const id = defaultTimeSlots({ geo: 'Indonesia', timezone: 'Asia/Jakarta' })
    expect(id.timezone).toBe('Asia/Jakarta')
    expect(id.slots.length).toBeGreaterThan(0)
    id.slots.forEach((s) => expect(isValidTime(s)).toBe(true))
  })

  it('returns US slots for America timezone', () => {
    const us = defaultTimeSlots({ timezone: 'America/New_York' })
    expect(us.slots.length).toBeGreaterThan(0)
    us.slots.forEach((s) => expect(isValidTime(s)).toBe(true))
  })

  it('falls back to default slots', () => {
    const d = defaultTimeSlots({})
    expect(d.slots.length).toBeGreaterThan(0)
    expect(d.note.length).toBeGreaterThan(0)
  })

  it('validates HH:mm format', () => {
    expect(isValidTime('07:30')).toBe(true)
    expect(isValidTime('23:59')).toBe(true)
    expect(isValidTime('24:00')).toBe(false)
    expect(isValidTime('7:30')).toBe(false)
    expect(isValidTime('abc')).toBe(false)
  })

  it('minutesUntilSlot is within 0..1440 and > 0', () => {
    const now = new Date('2026-08-05T00:00:00Z')
    const m = minutesUntilSlot(now, 'Asia/Jakarta', '07:30')
    expect(m).toBeGreaterThan(0)
    expect(m).toBeLessThan(24 * 60)
  })

  it('nextRunAt returns a future date for the nearest slot', () => {
    const now = new Date()
    const next = nextRunAt(['07:30', '19:30'], 'Asia/Jakarta', now)
    expect(next).not.toBeNull()
    expect(next!.getTime()).toBeGreaterThan(now.getTime())
  })

  it('nextRunAt returns null when no valid slots', () => {
    expect(nextRunAt([], 'Asia/Jakarta')).toBeNull()
    expect(nextRunAt(['invalid'], 'Asia/Jakarta')).toBeNull()
  })

  it('slotsInHorizon returns future slots with correct tz times', () => {
    // 2026-08-05 03:00 UTC = 10:00 WIB (Asia/Jakarta UTC+7)
    const now = new Date('2026-08-05T03:00:00Z')
    const slots = slotsInHorizon(['07:30', '19:30'], 'Asia/Jakarta', 3, now)
    expect(slots.length).toBe(5) // 19:30 hari ini + 2 slot x 2 hari berikutnya (07:30 hari ini lewat)
    // Semua runAt di masa depan
    slots.forEach((s) => expect(s.runAt.getTime()).toBeGreaterThan(now.getTime()))
    // Slot pertama = 19:30 WIB hari ini = 12:30 UTC
    expect(slots[0].slot).toBe('19:30')
    expect(slots[0].runAt.toISOString()).toBe('2026-08-05T12:30:00.000Z')
    expect(slots[0].dateKey).toBe('2026-08-05')
    // Slot kedua = 07:30 WIB besok = 00:30 UTC 06/08
    expect(slots[1].slot).toBe('07:30')
    expect(slots[1].runAt.toISOString()).toBe('2026-08-06T00:30:00.000Z')
    expect(slots[1].dateKey).toBe('2026-08-06')
  })

  it('slotsInHorizon returns empty for invalid times', () => {
    expect(slotsInHorizon([], 'Asia/Jakarta', 3)).toEqual([])
    expect(slotsInHorizon(['invalid'], 'Asia/Jakarta', 3)).toEqual([])
  })
})

describe('isSlotInPreferredTimes', () => {
  it('returns true when slot HH:mm matches preferredTimes in tz', () => {
    // 2026-08-08T12:00:00.000Z = 19:00 WIB
    expect(
      isSlotInPreferredTimes('2026-08-08T12:00:00.000Z', 'Asia/Jakarta', ['19:00']),
    ).toBe(true)
  })

  it('returns false when slot is obsolete (not in current preferredTimes)', () => {
    expect(
      isSlotInPreferredTimes('2026-08-08T12:00:00.000Z', 'Asia/Jakarta', ['07:30']),
    ).toBe(false)
  })

  it('returns true when preferredTimes is empty (no schedule configured)', () => {
    expect(isSlotInPreferredTimes('2026-08-08T12:00:00.000Z', 'Asia/Jakarta', [])).toBe(
      true,
    )
  })

  it('matches exact minute (not just hour)', () => {
    expect(
      isSlotInPreferredTimes('2026-08-08T12:00:00.000Z', 'Asia/Jakarta', ['19:01']),
    ).toBe(false)
  })
})
