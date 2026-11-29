import { describe, it, expect } from "@jest/globals"
import {
  toAnalytics,
  toAnalyticsOpenHouse,
  type AnalyticsInput,
  type AnalyticsOpenHouseRow,
} from "../mappers/agentAnalyticsMapper.js"
import { ANALYTICS_BASIS } from "../constants/agentAnalytics.js"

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

const FROM = new Date("2026-05-29T10:00:00.000Z")
const TO = new Date("2026-11-29T10:00:00.000Z")

const openHouse = (id: number, overrides: Partial<AnalyticsOpenHouseRow> = {}): AnalyticsOpenHouseRow => ({
  openhouse_id: id,
  external_id: `mock-1-${id}`,
  start_datetime: new Date("2026-12-01T00:00:00.000Z"),
  end_datetime: new Date("2026-12-01T00:30:00.000Z"),
  status: "SCHEDULED",
  ...overrides,
})

const input = (overrides: Partial<AnalyticsInput> = {}): AnalyticsInput => ({
  trackedId: 12,
  period: "6m",
  from: FROM,
  to: TO,
  property: SNAPSHOT as unknown as AnalyticsInput["property"],
  saves: { inPeriod: 3, allTime: 10 },
  interest: { inPeriod: 2, allTime: 7 },
  upcoming: [openHouse(1)],
  history: [openHouse(2)],
  entryCounts: new Map([
    [1, 4],
    [2, 5],
  ]),
  trend: {
    granularity: "week",
    buckets: [{ start: new Date("2026-11-23T00:00:00.000Z"), partial: true, saves: 2, openHouseInterest: 1 }],
  },
  ...overrides,
})

const run = (overrides: Partial<AnalyticsInput> = {}) => toAnalytics(input(overrides))

describe("toAnalyticsOpenHouse", () => {
  it("answers the fields of the open house and the number of users who added it", () => {
    expect(toAnalyticsOpenHouse(openHouse(1), 4)).toEqual({
      externalId: "mock-1-1",
      startDatetime: new Date("2026-12-01T00:00:00.000Z"),
      endDatetime: new Date("2026-12-01T00:30:00.000Z"),
      status: "SCHEDULED",
      interestCount: 4,
    })
  })

  it("answers null for an open house that has no id at the data source", () => {
    expect(toAnalyticsOpenHouse(openHouse(1, { external_id: null }), 4)).toBeNull()
  })
})

describe("toAnalytics: the answer", () => {
  it("passes on the id, the period and the two ends of it", () => {
    const result = run()

    expect([result?.trackedId, result?.period, result?.from, result?.to]).toEqual([12, "6m", FROM, TO])
  })

  it("answers exactly these fields: nothing about a person", () => {
    expect(Object.keys(run() ?? {}).sort()).toEqual([
      "basis",
      "from",
      "history",
      "openHouseInterest",
      "period",
      "property",
      "saves",
      "to",
      "trackedId",
      "trend",
      "upcoming",
    ])
  })

  it("answers exactly the fields of a summary for the property", () => {
    expect(Object.keys(run()?.property ?? {}).sort()).toEqual([
      "address", "bathrooms", "bedrooms", "carSpaces", "displayPrice", "externalId", "latitude",
      "longitude", "openHouses", "postcode", "price", "propertyType", "source", "state", "suburb",
      "thumbnailUrl",
    ])
  })

  it("answers the figures of the period and of all time, each where it belongs", () => {
    const result = run()

    expect(result?.saves).toEqual({ inPeriod: 3, allTime: 10 })
    expect(result?.openHouseInterest).toEqual({ inPeriod: 2, allTime: 7 })
  })

  it("says what the figures are, and that they are not the demand of the whole market", () => {
    const result = run()

    expect(result?.basis).toBe(ANALYTICS_BASIS)
    expect(result?.basis).toContain("not total market demand")
  })
})

describe("toAnalytics: the open houses", () => {
  it("answers exactly these fields for each open house: nothing about a person", () => {
    const result = run()

    expect(Object.keys(result?.upcoming[0] ?? {}).sort()).toEqual([
      "endDatetime",
      "externalId",
      "interestCount",
      "startDatetime",
      "status",
    ])
  })

  it("gives each open house the number of users who added it, and 0 when nobody did", () => {
    const result = run({ entryCounts: new Map([[1, 4]]) })

    expect(result?.upcoming[0]?.interestCount).toBe(4)
    expect(result?.history[0]?.interestCount).toBe(0)
  })

  it("keeps the order of each list", () => {
    const result = run({
      upcoming: [openHouse(3), openHouse(1)],
      history: [openHouse(4), openHouse(2)],
    })

    expect(result?.upcoming.map((item) => item.externalId)).toEqual(["mock-1-3", "mock-1-1"])
    expect(result?.history.map((item) => item.externalId)).toEqual(["mock-1-4", "mock-1-2"])
  })

  it("leaves out an open house that has no id at the data source, in both lists", () => {
    const result = run({
      upcoming: [openHouse(1, { external_id: null }), openHouse(3)],
      history: [openHouse(2, { external_id: null }), openHouse(4)],
    })

    expect(result?.upcoming.map((item) => item.externalId)).toEqual(["mock-1-3"])
    expect(result?.history.map((item) => item.externalId)).toEqual(["mock-1-4"])
  })

  it("does not mix the open houses to come with the ones that finished", () => {
    const result = run()

    expect(result?.upcoming.map((item) => item.externalId)).toEqual(["mock-1-1"])
    expect(result?.history.map((item) => item.externalId)).toEqual(["mock-1-2"])
  })
})

describe("toAnalytics: what must not leave", () => {
  it("does not let a user or a note out that a query loaded by mistake", () => {
    const text = JSON.stringify(
      run({
        property: {
          ...SNAPSHOT,
          user: { name: "Someone Private" },
          note: { content: "a private note" },
        } as unknown as AnalyticsInput["property"],
        upcoming: [
          { ...openHouse(1), user: { email: "private@example.com" } } as unknown as AnalyticsOpenHouseRow,
        ],
      }),
    )

    expect(text).not.toContain("Someone Private")
    expect(text).not.toContain("private@example.com")
    expect(text).not.toContain("a private note")
  })

  it.each([
    ["no source", { source: null }],
    ["no id at the data source", { external_id: null }],
    ["a source that is not known", { source: "other" }],
  ])("answers null for a property with %s: it cannot be matched to a listing", (_label, overrides) => {
    expect(run({ property: { ...SNAPSHOT, ...overrides } as unknown as AnalyticsInput["property"] })).toBeNull()
  })
})
