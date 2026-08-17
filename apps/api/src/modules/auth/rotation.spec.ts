import { nextIndex, activeIndex } from './rotation'

describe('rotation (ADR-0016)', () => {
  it('wraps around (1→2→3→1)', () => {
    expect(nextIndex(0, 3)).toBe(1)
    expect(nextIndex(1, 3)).toBe(2)
    expect(nextIndex(2, 3)).toBe(0)
  })

  it('single app → always 0', () => {
    expect(nextIndex(0, 1)).toBe(0)
    expect(activeIndex(99, 1)).toBe(0)
  })

  it('activeIndex handles raw INCR overflow', () => {
    expect(activeIndex(4, 3)).toBe(1)
    expect(activeIndex(-1, 3)).toBe(2)
  })
})
