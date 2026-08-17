import { describe, expect, it } from "vitest"
import { formatNumber, truncate } from "./utils"

describe("formatNumber", () => {
  it("formats millions and thousands", () => {
    expect(formatNumber(1_500_000)).toBe("1.5M")
    expect(formatNumber(2_500)).toBe("2.5K")
  })

  it("formats small numbers with locale", () => {
    expect(formatNumber(42)).toBe((42).toLocaleString())
  })
})

describe("truncate", () => {
  it("returns original string when under max", () => {
    expect(truncate("hello", 10)).toBe("hello")
  })

  it("truncates with ellipsis", () => {
    expect(truncate("abcdefghij", 8)).toBe("abcde...")
  })
})
