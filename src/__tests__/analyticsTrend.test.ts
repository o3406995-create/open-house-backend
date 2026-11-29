import { describe, it, expect } from "@jest/globals"
import { buildTrend, type TrendEntry } from "../helper/analyticsTrend.js"

const at = (value: string) => new Date(value)
const iso = (date: Date) => date.toISOString()

// A Tuesday to a Sunday: the weeks that begin on Monday 9, 16 and 23 November
const FROM = at("2026-11-10T10:00:00.000Z")
const TO = at("2026-11-29T10:00:00.000Z")

const entry = (userId: number, value: string): TrendEntry => ({ userId, at: at(value) })

const weekly = (saves: string[], entries: TrendEntry[] = [], from = FROM, to = TO) =>
  buildTrend({ from, to, granularity: "week", saves: saves.map(at), entries })

const SAVES = [
  "2026-11-09T12:00:00.000Z", // in the first week, but before the period: not counted
  "2026-11-10T10:00:00.000Z", // exactly the start of the period
  "2026-11-17T08:00:00.000Z",
  "2026-11-24T08:00:00.000Z",
  "2026-11-25T08:00:00.000Z",
]

const ENTRIES = [
  entry(1, "2026-11-11T08:00:00.000Z"),
  entry(1, "2026-11-12T08:00:00.000Z"),
  entry(1, "2026-11-18T08:00:00.000Z"),
  entry(2, "2026-11-18T09:00:00.000Z"),
  entry(3, "2026-11-24T08:00:00.000Z"),
]

describe("buildTrend: the numbers", () => {
  it("counts the saves of each week, and leaves out one from before the period", () => {
    expect(weekly(SAVES, ENTRIES).buckets.map((bucket) => bucket.saves)).toEqual([1, 1, 2])
  })

  it("counts each user once in a week, however many open houses the user added", () => {
    expect(weekly(SAVES, ENTRIES).buckets.map((bucket) => bucket.openHouseInterest)).toEqual([1, 2, 1])
  })

  it("counts a user again in another week", () => {
    const interest = weekly(SAVES, ENTRIES).buckets.map((bucket) => bucket.openHouseInterest)
    const users = new Set(ENTRIES.map((item) => item.userId)).size

    expect(interest.reduce((sum, count) => sum + count, 0)).toBeGreaterThan(users)
  })

  it("has a week with 0 where nothing happened", () => {
    const result = weekly(
      ["2026-11-10T10:00:00.000Z", "2026-11-25T08:00:00.000Z"],
      [entry(1, "2026-11-11T08:00:00.000Z")],
    )

    expect(result.buckets.map((bucket) => [bucket.saves, bucket.openHouseInterest])).toEqual([
      [1, 1],
      [0, 0],
      [1, 0],
    ])
  })

  it("has 0 everywhere for a period in which nothing happened", () => {
    expect(weekly([]).buckets.map((bucket) => [bucket.saves, bucket.openHouseInterest])).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ])
  })
})

describe("buildTrend: the weeks", () => {
  it("begins each week on a Monday, and says that it is by week", () => {
    const result = weekly([])

    expect(result.granularity).toBe("week")
    expect(result.buckets.map((bucket) => iso(bucket.start))).toEqual([
      "2026-11-09T00:00:00.000Z",
      "2026-11-16T00:00:00.000Z",
      "2026-11-23T00:00:00.000Z",
    ])
  })

  it("marks the first week as partial when the period begins inside it, and the last one", () => {
    expect(weekly([]).buckets.map((bucket) => bucket.partial)).toEqual([true, false, true])
  })

  it("does not mark the first week as partial when the period begins at its start", () => {
    const result = weekly([], [], at("2026-11-09T00:00:00.000Z"))

    expect(result.buckets.map((bucket) => bucket.partial)).toEqual([false, false, true])
  })
})

describe("buildTrend: the edges", () => {
  it("counts a moment at the very start of the period, and not one a millisecond before it", () => {
    const result = weekly(["2026-11-10T09:59:59.999Z", "2026-11-10T10:00:00.000Z"])

    expect(result.buckets[0]?.saves).toBe(1)
  })

  it("counts a moment a little after the end when it is in the last bucket (the clock of the database)", () => {
    const result = weekly([iso(new Date(TO.getTime() + 60_000))])

    expect(result.buckets.map((bucket) => bucket.saves)).toEqual([0, 0, 1])
  })

  it("leaves out a moment that falls after the last bucket", () => {
    const result = weekly(["2026-11-30T00:00:00.000Z"], [entry(1, "2026-11-30T00:00:00.000Z")])

    expect(result.buckets.map((bucket) => [bucket.saves, bucket.openHouseInterest])).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ])
  })
})

describe("buildTrend: by month", () => {
  it("has a bucket for each month of a year, the first and the last of them partial", () => {
    const result = buildTrend({
      from: at("2025-11-29T10:00:00.000Z"),
      to: TO,
      granularity: "month",
      saves: [at("2025-11-30T00:00:00.000Z"), at("2026-11-02T00:00:00.000Z")],
      entries: [],
    })

    expect(result.granularity).toBe("month")
    expect(result.buckets).toHaveLength(13)
    expect(iso(result.buckets[0]?.start as Date)).toBe("2025-11-01T00:00:00.000Z")
    expect(iso(result.buckets[12]?.start as Date)).toBe("2026-11-01T00:00:00.000Z")
    expect(result.buckets.map((bucket) => bucket.saves)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1])
    expect([result.buckets[0]?.partial, result.buckets[1]?.partial, result.buckets[12]?.partial]).toEqual([
      true,
      false,
      true,
    ])
  })
})

describe("buildTrend: nothing about a person", () => {
  it("answers no id of a user", () => {
    const text = JSON.stringify(weekly(SAVES, [entry(987654, "2026-11-11T08:00:00.000Z")]))

    expect(text).not.toContain("987654")
    expect(text).not.toContain("userId")
  })

  it("answers exactly these fields for a bucket", () => {
    expect(Object.keys(weekly(SAVES, ENTRIES).buckets[0] ?? {}).sort()).toEqual([
      "openHouseInterest",
      "partial",
      "saves",
      "start",
    ])
  })

  it("does not change what it was given", () => {
    const saves = SAVES.map(at)
    const entries = [...ENTRIES]

    buildTrend({ from: FROM, to: TO, granularity: "week", saves, entries })

    expect(saves.map(iso)).toEqual(SAVES)
    expect(entries).toEqual(ENTRIES)
  })
})
