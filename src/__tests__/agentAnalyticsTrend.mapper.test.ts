import { describe, it, expect } from "@jest/globals"
import { toAnalytics, type AnalyticsInput } from "../mappers/agentAnalyticsMapper.js"

const SNAPSHOT = {
  external_id: "mock-1",
  source: "mock",
  address: "1 Example Street",
  suburb: "Brisbane",
  state: "QLD",
  postcode: "4000",
  price: 650000,
  display_price: "$650,000",
  bedrooms: 3,
  bathrooms: 2,
  property_type: "House",
  latitude: -27.47,
  longitude: 153.02,
}

const BUCKET = { start: new Date("2026-11-23T00:00:00.000Z"), partial: true, saves: 2, openHouseInterest: 1 }

const run = (trend: AnalyticsInput["trend"]) =>
  toAnalytics({
    trackedId: 12,
    period: "6m",
    from: new Date("2026-05-29T10:00:00.000Z"),
    to: new Date("2026-11-29T10:00:00.000Z"),
    property: SNAPSHOT as unknown as AnalyticsInput["property"],
    saves: { inPeriod: 3, allTime: 10 },
    interest: { inPeriod: 2, allTime: 7 },
    upcoming: [],
    history: [],
    entryCounts: new Map(),
    trend,
  })

describe("toAnalytics: the trend", () => {
  it("passes on the granularity and the buckets", () => {
    expect(run({ granularity: "week", buckets: [BUCKET] })?.trend).toEqual({
      granularity: "week",
      buckets: [BUCKET],
    })
  })

  it("answers exactly these fields for the trend", () => {
    expect(Object.keys(run({ granularity: "month", buckets: [] })?.trend ?? {}).sort()).toEqual([
      "buckets",
      "granularity",
    ])
  })

  it("answers exactly these fields for a bucket, and nothing else that a bucket carries", () => {
    const stray = { ...BUCKET, userId: 987654 } as unknown as AnalyticsInput["trend"]["buckets"][number]

    const result = run({ granularity: "week", buckets: [stray] })

    expect(Object.keys(result?.trend.buckets[0] ?? {}).sort()).toEqual([
      "openHouseInterest",
      "partial",
      "saves",
      "start",
    ])
    expect(JSON.stringify(result)).not.toContain("987654")
  })

  it("answers no buckets for a trend that has none", () => {
    expect(run({ granularity: "week", buckets: [] })?.trend.buckets).toEqual([])
  })
})
