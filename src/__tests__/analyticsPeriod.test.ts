import { describe, it, expect } from "@jest/globals"
import { isAnalyticsPeriod, periodStart } from "../helper/analyticsPeriod.js"

describe("periodStart", () => {
  it.each([
    ["3m", "2026-11-29T10:00:00.000Z", "2026-08-29T10:00:00.000Z"],
    ["6m", "2026-11-29T10:00:00.000Z", "2026-05-29T10:00:00.000Z"],
    ["1y", "2026-11-29T10:00:00.000Z", "2025-11-29T10:00:00.000Z"],
    // A day that the month it reaches does not have: the last day of that month
    ["3m", "2026-05-31T10:00:00.000Z", "2026-02-28T10:00:00.000Z"],
    ["6m", "2026-08-31T23:59:59.999Z", "2026-02-28T23:59:59.999Z"],
    ["3m", "2026-01-31T00:00:00.000Z", "2025-10-31T00:00:00.000Z"],
    // Leap years
    ["3m", "2024-05-31T12:00:00.000Z", "2024-02-29T12:00:00.000Z"],
    ["1y", "2028-02-29T12:00:00.000Z", "2027-02-28T12:00:00.000Z"],
    ["6m", "2024-02-29T12:00:00.000Z", "2023-08-29T12:00:00.000Z"],
    ["1y", "2026-03-01T00:00:00.000Z", "2025-03-01T00:00:00.000Z"],
  ] as const)("%s back from %s is %s", (period, now, expected) => {
    expect(periodStart(period, new Date(now)).toISOString()).toBe(expected)
  })

  it("does not change the date that it was given", () => {
    const now = new Date("2026-05-31T10:00:00.000Z")

    periodStart("3m", now)

    expect(now.toISOString()).toBe("2026-05-31T10:00:00.000Z")
  })
})

describe("isAnalyticsPeriod", () => {
  it.each(["3m", "6m", "1y"])("accepts %j", (value) => {
    expect(isAnalyticsPeriod(value)).toBe(true)
  })

  it.each(["", "1m", "12m", "6M", "all", " 6m", "3m "])("rejects %j", (value) => {
    expect(isAnalyticsPeriod(value)).toBe(false)
  })
})
