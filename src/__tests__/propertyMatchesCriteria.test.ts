import { describe, it, expect } from "@jest/globals"
import { propertyMatchesCriteria } from "../helper/propertyMatchesCriteria.js"
import { distanceInMeters } from "../helper/distance.js"
import type { PropertyDetailDTO, PropertySearchCriteria } from "../types/property.js"

// No fakes: the filter of the mock data source is a pure function. What is checked is who stays in a search and who goes, at the
// edges of each criterion.
const CENTRE = { latitude: -27.47, longitude: 153.02 }

// About 1,112 m north of the centre, and about 986 m east of it (a degree of longitude is shorter here than a degree of latitude)
const NORTH = { latitude: CENTRE.latitude + 0.01, longitude: CENTRE.longitude }
const EAST = { latitude: CENTRE.latitude, longitude: CENTRE.longitude + 0.01 }

const property = (extra: Partial<PropertyDetailDTO> = {}): PropertyDetailDTO => ({
  externalId: "p-1",
  source: "mock",
  address: "1 Test Street, Brisbane",
  suburb: "Brisbane",
  state: "QLD",
  postcode: "4000",
  price: 650000,
  displayPrice: "$650,000",
  bedrooms: 3,
  bathrooms: 2,
  carSpaces: 1,
  propertyType: "House",
  latitude: CENTRE.latitude,
  longitude: CENTRE.longitude,
  thumbnailUrl: null,
  openHouses: [],
  landSizeSqm: null,
  description: null,
  listingUrl: null,
  images: [],
  agent: null,
  ...extra,
})

const criteria = (extra: Partial<PropertySearchCriteria> = {}): PropertySearchCriteria => ({
  ...CENTRE,
  radiusMeters: 5000,
  ...extra,
})

describe("distanceInMeters", () => {
  it("is 0 between a point and itself", () => {
    expect(distanceInMeters(CENTRE.latitude, CENTRE.longitude, CENTRE.latitude, CENTRE.longitude)).toBe(0)
  })

  it("is about 111 km for a degree of latitude", () => {
    const distance = distanceInMeters(CENTRE.latitude, CENTRE.longitude, CENTRE.latitude + 1, CENTRE.longitude)

    expect(Math.abs(distance - 111_195)).toBeLessThan(500)
  })

  it("is shorter for a degree of longitude away from the equator (about 98.6 km at this latitude)", () => {
    const distance = distanceInMeters(CENTRE.latitude, CENTRE.longitude, CENTRE.latitude, CENTRE.longitude + 1)

    expect(distance).toBeGreaterThan(98_000)
    expect(distance).toBeLessThan(99_500)
  })

  it("is the same both ways", () => {
    const there = distanceInMeters(-27.47, 153.02, -33.87, 151.21)
    const back = distanceInMeters(-33.87, 151.21, -27.47, 153.02)

    expect(there).toBeCloseTo(back, 6)
  })
})

describe("propertyMatchesCriteria: the radius", () => {
  it("keeps a property inside the radius and drops one outside it, to the north", () => {
    expect(propertyMatchesCriteria(property(NORTH), criteria({ radiusMeters: 1200 }))).toBe(true)
    expect(propertyMatchesCriteria(property(NORTH), criteria({ radiusMeters: 1000 }))).toBe(false)
  })

  it("does the same to the east, where a degree is shorter", () => {
    expect(propertyMatchesCriteria(property(EAST), criteria({ radiusMeters: 1000 }))).toBe(true)
    expect(propertyMatchesCriteria(property(EAST), criteria({ radiusMeters: 900 }))).toBe(false)
  })

  it.each([
    [null, null],
    [null, CENTRE.longitude],
    [CENTRE.latitude, null],
  ])("keeps a property whose position is not known (%s, %s): the distance cannot be checked", (latitude, longitude) => {
    expect(propertyMatchesCriteria(property({ latitude, longitude }), criteria({ radiusMeters: 1 }))).toBe(true)
  })
})

// Each row: what is asked for, and whether the default property (3 bedrooms, 2 bathrooms, 650,000) stays. The limits are inclusive.
const LIMITS: [string, Partial<PropertySearchCriteria>, boolean][] = [
  ["minBedrooms 3 keeps 3 bedrooms", { minBedrooms: 3 }, true],
  ["minBedrooms 4 drops 3 bedrooms", { minBedrooms: 4 }, false],
  ["maxBedrooms 3 keeps 3 bedrooms", { maxBedrooms: 3 }, true],
  ["maxBedrooms 2 drops 3 bedrooms", { maxBedrooms: 2 }, false],
  ["minBathrooms 2 keeps 2 bathrooms", { minBathrooms: 2 }, true],
  ["minBathrooms 3 drops 2 bathrooms", { minBathrooms: 3 }, false],
  ["maxBathrooms 2 keeps 2 bathrooms", { maxBathrooms: 2 }, true],
  ["maxBathrooms 1 drops 2 bathrooms", { maxBathrooms: 1 }, false],
  ["minPrice 650000 keeps 650000", { minPrice: 650000 }, true],
  ["minPrice 650001 drops 650000", { minPrice: 650001 }, false],
  ["maxPrice 650000 keeps 650000", { maxPrice: 650000 }, true],
  ["maxPrice 649999 drops 650000", { maxPrice: 649999 }, false],
]

describe("propertyMatchesCriteria: the limits", () => {
  it.each(LIMITS)("%s", (_label, extra, expected) => {
    expect(propertyMatchesCriteria(property(), criteria(extra))).toBe(expected)
  })

  it.each([
    ["minPrice", 1_000_000],
    ["maxPrice", 1],
  ])("keeps a property that has no price when %s is asked for: the price cannot be checked", (key, value) => {
    const asked = criteria({ [key]: value } as Partial<PropertySearchCriteria>)

    expect(propertyMatchesCriteria(property({ price: null }), asked)).toBe(true)
  })
})

describe("propertyMatchesCriteria: the type", () => {
  it("compares the type without regard to case", () => {
    expect(propertyMatchesCriteria(property({ propertyType: "House" }), criteria({ propertyType: "house" }))).toBe(true)
  })

  it("drops a property of another type", () => {
    expect(propertyMatchesCriteria(property({ propertyType: "House" }), criteria({ propertyType: "Unit" }))).toBe(false)
  })

  it("does not filter by type when the type is empty", () => {
    expect(propertyMatchesCriteria(property(), criteria({ propertyType: "" }))).toBe(true)
  })
})

describe("propertyMatchesCriteria: all criteria together", () => {
  const ALL = criteria({
    radiusMeters: 5000,
    minBedrooms: 2,
    maxBedrooms: 4,
    minBathrooms: 1,
    maxBathrooms: 3,
    minPrice: 500000,
    maxPrice: 700000,
    propertyType: "house",
  })

  it("keeps a property that meets every criterion", () => {
    expect(propertyMatchesCriteria(property(), ALL)).toBe(true)
  })

  it.each<[string, Partial<PropertyDetailDTO>]>([
    ["is too far", { latitude: CENTRE.latitude + 0.1 }],
    ["has too few bedrooms", { bedrooms: 1 }],
    ["has too many bedrooms", { bedrooms: 5 }],
    ["has too few bathrooms", { bathrooms: 0 }],
    ["has too many bathrooms", { bathrooms: 4 }],
    ["is too cheap", { price: 400000 }],
    ["is too dear", { price: 800000 }],
    ["is of another type", { propertyType: "Unit" }],
  ])("drops a property that meets every criterion but one: it %s", (_label, own) => {
    expect(propertyMatchesCriteria(property(own), ALL)).toBe(false)
  })
})

// The dates are about the open houses. This one is on 10 December 2026, from 10:00 to 10:30 (UTC).
type OpenHouse = PropertyDetailDTO["openHouses"][number]
const openHouse = (start: string, end: string, status: OpenHouse["status"] = "SCHEDULED"): OpenHouse => ({
  externalId: `oh-${start}`,
  startDatetime: new Date(start),
  endDatetime: new Date(end),
  status,
})
const OPEN = openHouse("2026-12-10T10:00:00.000Z", "2026-12-10T10:30:00.000Z")
const withOpenHouse = property({ openHouses: [OPEN] })

describe("propertyMatchesCriteria: the dates", () => {
  const DATES: [string, Partial<PropertySearchCriteria>, boolean][] = [
    ["a window around the open house keeps it", { startDate: new Date("2026-12-10T00:00:00.000Z"), endDate: new Date("2026-12-11T00:00:00.000Z") }, true],
    ["a start date exactly at the end of the open house keeps it", { startDate: new Date("2026-12-10T10:30:00.000Z") }, true],
    ["a start date just after the end of the open house drops it", { startDate: new Date("2026-12-10T10:30:00.001Z") }, false],
    ["an end date exactly at the start of the open house keeps it", { endDate: new Date("2026-12-10T10:00:00.000Z") }, true],
    ["an end date just before the start of the open house drops it", { endDate: new Date("2026-12-10T09:59:59.999Z") }, false],
    ["a start date alone, before the open house, keeps it", { startDate: new Date("2026-12-09T00:00:00.000Z") }, true],
    ["a start date alone, after the open house, drops it", { startDate: new Date("2026-12-11T00:00:00.000Z") }, false],
    ["an end date alone, after the open house, keeps it", { endDate: new Date("2026-12-11T00:00:00.000Z") }, true],
    ["an end date alone, before the open house, drops it", { endDate: new Date("2026-12-09T00:00:00.000Z") }, false],
  ]

  it.each(DATES)("%s", (_label, extra, expected) => {
    expect(propertyMatchesCriteria(withOpenHouse, criteria(extra))).toBe(expected)
  })

  it("does not look at the open houses when no date is asked for, so a property without any stays", () => {
    expect(propertyMatchesCriteria(property({ openHouses: [] }), criteria())).toBe(true)
  })

  it.each<[string, Partial<PropertySearchCriteria>]>([
    ["a start date", { startDate: new Date("2026-12-01T00:00:00.000Z") }],
    ["an end date", { endDate: new Date("2026-12-31T00:00:00.000Z") }],
  ])("drops a property without any open house when %s is asked for", (_label, extra) => {
    expect(propertyMatchesCriteria(property({ openHouses: [] }), criteria(extra))).toBe(false)
  })

  it("does not count a cancelled open house", () => {
    const cancelled = property({ openHouses: [openHouse("2026-12-10T10:00:00.000Z", "2026-12-10T10:30:00.000Z", "CANCELLED")] })
    const window = { startDate: new Date("2026-12-10T00:00:00.000Z"), endDate: new Date("2026-12-11T00:00:00.000Z") }

    expect(propertyMatchesCriteria(cancelled, criteria(window))).toBe(false)
  })

  it("keeps a property when one of its open houses is in the window and the other is not", () => {
    const two = property({ openHouses: [openHouse("2026-12-01T10:00:00.000Z", "2026-12-01T10:30:00.000Z"), OPEN] })
    const window = { startDate: new Date("2026-12-10T00:00:00.000Z"), endDate: new Date("2026-12-11T00:00:00.000Z") }

    expect(propertyMatchesCriteria(two, criteria(window))).toBe(true)
  })

  it("drops a property when a window falls between its open houses", () => {
    const two = property({ openHouses: [openHouse("2026-12-01T10:00:00.000Z", "2026-12-01T10:30:00.000Z"), OPEN] })
    const window = { startDate: new Date("2026-12-05T00:00:00.000Z"), endDate: new Date("2026-12-06T00:00:00.000Z") }

    expect(propertyMatchesCriteria(two, criteria(window))).toBe(false)
  })
})

describe("propertyMatchesCriteria: auction only", () => {
  it.each(["Auction", "AUCTION - Guide $900,000"])("keeps a listing that shows %j when only auctions are asked for", (displayPrice) => {
    expect(propertyMatchesCriteria(property({ displayPrice }), criteria({ auctionOnly: true }))).toBe(true)
  })

  it.each(["$650,000", "Price withheld"])("drops a listing that shows %j when only auctions are asked for", (displayPrice) => {
    expect(propertyMatchesCriteria(property({ displayPrice }), criteria({ auctionOnly: true }))).toBe(false)
  })

  it.each([
    ["false", { auctionOnly: false }],
    ["not given", {}],
  ])("keeps a listing that is not for auction when auctionOnly is %s", (_label, extra) => {
    expect(propertyMatchesCriteria(property({ displayPrice: "$650,000" }), criteria(extra))).toBe(true)
  })

  it("applies to the other criteria as well: an auction that is too far is dropped", () => {
    const far = property({ displayPrice: "Auction", latitude: CENTRE.latitude + 0.1 })

    expect(propertyMatchesCriteria(far, criteria({ auctionOnly: true }))).toBe(false)
  })
})
