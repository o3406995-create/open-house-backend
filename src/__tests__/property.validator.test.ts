import { describe, it, expect } from "@jest/globals"
import { propertyIdParamSchema, propertySearchSchema } from "../validators/property.validator.js"
import {
  MAX_SEARCH_RADIUS_METERS,
  PROPERTY_ERROR_INVALID_ID,
  PROPERTY_ID_MAX_LENGTH,
  SEARCH_ERROR_BATHROOM_RANGE,
  SEARCH_ERROR_BEDROOM_RANGE,
  SEARCH_ERROR_DATE_RANGE,
  SEARCH_ERROR_LATITUDE,
  SEARCH_ERROR_LONGITUDE,
  SEARCH_ERROR_NEGATIVE,
  SEARCH_ERROR_PRICE_RANGE,
  SEARCH_ERROR_RADIUS_MAX,
  SEARCH_ERROR_RADIUS_POSITIVE,
} from "../constants/property.js"

// The real schemas, no fakes. What is checked is what a search may ask for, at the edges of each field, and what each refusal says
// (the message is what the caller reads in "errors").
const VALID = { latitude: -27.47, longitude: 153.02, radiusMeters: 2000 }

const search = (extra: Record<string, unknown> = {}) => propertySearchSchema.safeParse({ ...VALID, ...extra })

const problems = (extra: Record<string, unknown> = {}) => {
  const result = search(extra)
  return result.success ? null : result.error.flatten().fieldErrors
}

const FILTER_KEYS = ["minPrice", "maxPrice", "minBedrooms", "maxBedrooms", "minBathrooms", "maxBathrooms"]

describe("propertySearchSchema: the position and the radius", () => {
  it("accepts the position and the radius alone", () => {
    expect(search().success).toBe(true)
  })

  it.each([-90, 90])("accepts the latitude %s, the edge", (latitude) => {
    expect(search({ latitude }).success).toBe(true)
  })

  it.each([-90.01, 90.01])("refuses the latitude %s, with its message", (latitude) => {
    expect(problems({ latitude })).toEqual({ latitude: [SEARCH_ERROR_LATITUDE] })
  })

  it.each([-180, 180])("accepts the longitude %s, the edge", (longitude) => {
    expect(search({ longitude }).success).toBe(true)
  })

  it.each([-180.01, 180.01])("refuses the longitude %s, with its message", (longitude) => {
    expect(problems({ longitude })).toEqual({ longitude: [SEARCH_ERROR_LONGITUDE] })
  })

  it("accepts the largest radius", () => {
    expect(search({ radiusMeters: MAX_SEARCH_RADIUS_METERS }).success).toBe(true)
  })

  it("refuses a radius above the largest, with its message", () => {
    expect(problems({ radiusMeters: MAX_SEARCH_RADIUS_METERS + 1 })).toEqual({ radiusMeters: [SEARCH_ERROR_RADIUS_MAX] })
  })

  it.each([0, -5])("refuses the radius %s, which is not above 0, with its message", (radiusMeters) => {
    expect(problems({ radiusMeters })).toEqual({ radiusMeters: [SEARCH_ERROR_RADIUS_POSITIVE] })
  })

  it("asks for the position and the radius", () => {
    const result = propertySearchSchema.safeParse({})

    expect(result.success).toBe(false)
    expect(Object.keys(result.success ? {} : result.error.flatten().fieldErrors).sort()).toEqual([
      "latitude",
      "longitude",
      "radiusMeters",
    ])
  })

  it("does not take a number that comes as text", () => {
    expect(problems({ latitude: "-27.47" })).toHaveProperty("latitude")
  })
})

describe("propertySearchSchema: the filters", () => {
  it.each(FILTER_KEYS)("refuses a negative %s, with its message", (key) => {
    expect(problems({ [key]: -1 })).toEqual({ [key]: [SEARCH_ERROR_NEGATIVE] })
  })

  it("accepts 0 for every filter", () => {
    expect(search(Object.fromEntries(FILTER_KEYS.map((key) => [key, 0]))).success).toBe(true)
  })

  it.each(["minBedrooms", "maxBedrooms", "minBathrooms", "maxBathrooms"])("refuses %s that is not a whole number", (key) => {
    expect(problems({ [key]: 2.5 })).toHaveProperty(key)
  })

  it("accepts prices that are not whole numbers", () => {
    expect(search({ minPrice: 100.5, maxPrice: 650000.5 }).success).toBe(true)
  })

  it.each([
    ["minPrice", "maxPrice", SEARCH_ERROR_PRICE_RANGE],
    ["minBedrooms", "maxBedrooms", SEARCH_ERROR_BEDROOM_RANGE],
    ["minBathrooms", "maxBathrooms", SEARCH_ERROR_BATHROOM_RANGE],
  ])("refuses %s above %s, with its message under the minimum", (min, max, message) => {
    expect(problems({ [min]: 5, [max]: 4 })).toEqual({ [min]: [message] })
  })

  it("refuses a start date after the end date, with its message under the start date", () => {
    expect(problems({ startDate: "2026-12-02", endDate: "2026-12-01" })).toEqual({
      startDate: [SEARCH_ERROR_DATE_RANGE],
    })
  })

  it("accepts a minimum equal to its maximum, and a start date equal to the end date", () => {
    const equal = {
      minPrice: 5,
      maxPrice: 5,
      minBedrooms: 2,
      maxBedrooms: 2,
      minBathrooms: 1,
      maxBathrooms: 1,
      startDate: "2026-12-01",
      endDate: "2026-12-01",
    }

    expect(search(equal).success).toBe(true)
  })

  it("accepts a minimum without its maximum, and a start date without an end date", () => {
    expect(search({ minPrice: 5, minBedrooms: 2, minBathrooms: 1, startDate: "2026-12-01" }).success).toBe(true)
  })

  it("turns a date that comes as text into a date", () => {
    const result = search({ startDate: "2026-12-01" })

    expect(result.success && result.data.startDate).toEqual(new Date("2026-12-01"))
  })

  it("refuses a date that is not a date", () => {
    expect(problems({ startDate: "not a date" })).toHaveProperty("startDate")
  })

  it("accepts auctionOnly as true or false, and not as text", () => {
    expect(search({ auctionOnly: true }).success).toBe(true)
    expect(search({ auctionOnly: false }).success).toBe(true)
    expect(problems({ auctionOnly: "true" })).toHaveProperty("auctionOnly")
  })

  it("accepts a property type as text, and not as a number", () => {
    expect(search({ propertyType: "House" }).success).toBe(true)
    expect(problems({ propertyType: 5 })).toHaveProperty("propertyType")
  })
})

// The id goes into the address that is asked of the data source, so what it may hold matters
const idProblems = (externalId: unknown) => {
  const result = propertyIdParamSchema.safeParse({ externalId })
  return result.success ? null : (result.error.flatten().fieldErrors.externalId ?? [])
}

describe("propertyIdParamSchema", () => {
  it.each(["mock-1", "2018123456", "A_b-9", "a".repeat(PROPERTY_ID_MAX_LENGTH)])("accepts the id %s", (id) => {
    expect(idProblems(id)).toBeNull()
  })

  it.each(["", "a".repeat(PROPERTY_ID_MAX_LENGTH + 1), "a/b", "..", "a b", "a?b=1", "a%2Fb"])(
    "refuses the id %j, with the message of an invalid id",
    (id) => {
      const messages = idProblems(id)

      expect(messages?.length).toBeGreaterThan(0)
      expect(messages?.every((message) => message === PROPERTY_ERROR_INVALID_ID)).toBe(true)
    }
  )

  it("refuses a request without an id", () => {
    expect(propertyIdParamSchema.safeParse({}).success).toBe(false)
  })
})
