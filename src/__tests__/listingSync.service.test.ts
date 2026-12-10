import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import { SYNC_MAX_FAILURES, SYNC_PROPERTY_LIMIT } from "../constants/listingSync.js"
import type { PropertyDetailDTO } from "../types/property.js"

// The repository and the property service are replaced with fakes, so these tests cover the decisions of the sync: what
// is asked of the data source, what is written for a listing that is there, one that is gone and one that fails. The service is
// loaded AFTER the fakes are registered (see savedProperty.service.test.ts for why).
type Watched = { property_id: number; external_id: string | null }

const mockFindWatched = jest.fn<(source: string, limit: number) => Promise<Watched[]>>()
const mockRefresh = jest.fn<(id: number, record: unknown, listed: string[], now: Date) => Promise<number>>()
const mockMarkOffMarket = jest.fn<(id: number, now: Date) => Promise<number>>()
const mockTouch = jest.fn<(id: number, now: Date) => Promise<unknown>>()
const mockFindById = jest.fn<(externalId: string) => Promise<PropertyDetailDTO | null>>()
const mockActiveSource = jest.fn<() => string>()

let listingSyncService: typeof import("../services/listingSync.service.js").listingSyncService

beforeAll(async () => {
  jest.doMock("../repositories/listingSync.repository.js", () => ({
    listingSyncRepository: {
      findWatched: (source: string, limit: number) => mockFindWatched(source, limit),
      refresh: (id: number, record: unknown, listed: string[], now: Date) => mockRefresh(id, record, listed, now),
      markOffMarket: (id: number, now: Date) => mockMarkOffMarket(id, now),
      touch: (id: number, now: Date) => mockTouch(id, now),
    },
  }))
  jest.doMock("../services/property.service.js", () => ({
    propertyService: {
      findById: (externalId: string) => mockFindById(externalId),
      getActiveSource: () => mockActiveSource(),
    },
  }))

  const loaded = await import("../services/listingSync.service.js")
  listingSyncService = loaded.listingSyncService
})

const NOW = new Date("2026-12-10T00:00:00.000Z")

function listing(externalId: string, openHouseIds: string[] = []): PropertyDetailDTO {
  return {
    externalId,
    source: "domain",
    address: "1 Test Street",
    suburb: "Brisbane",
    state: "QLD",
    postcode: "4000",
    price: 800000.4,
    displayPrice: "$800,000",
    bedrooms: 3,
    bathrooms: 2,
    parking: 1,
    propertyType: "House",
    latitude: -27.47,
    longitude: 153.02,
    thumbnailUrl: null,
    openHouses: openHouseIds.map((id) => ({
      externalId: id,
      startDatetime: new Date("2026-12-12T01:00:00.000Z"),
      endDatetime: new Date("2026-12-12T01:30:00.000Z"),
      status: "SCHEDULED" as const,
    })),
    landSizeSqm: null,
    description: null,
    listingUrl: null,
    images: ["https://example.com/a.jpg"],
    agent: null,
  } as unknown as PropertyDetailDTO
}

beforeEach(() => {
  for (const fake of [mockFindWatched, mockRefresh, mockMarkOffMarket, mockTouch, mockFindById, mockActiveSource]) fake.mockReset()
  mockActiveSource.mockReturnValue("domain")
  mockFindWatched.mockResolvedValue([])
  mockRefresh.mockResolvedValue(0)
  mockMarkOffMarket.mockResolvedValue(0)
  mockTouch.mockResolvedValue(undefined)
})

describe("listingSyncService.run", () => {
  it("only asks for the listings of the active data source, with the limit of one run", async () => {
    mockActiveSource.mockReturnValue("mock")

    await listingSyncService.run(NOW)

    expect(mockFindWatched).toHaveBeenCalledWith("mock", SYNC_PROPERTY_LIMIT)
  })

  it("does nothing, and says so, when nobody cares about a listing", async () => {
    const result = await listingSyncService.run(NOW)

    expect(result).toEqual({ checked: 0, refreshed: 0, removed: 0, openHousesCancelled: 0, failed: 0, stopped: false })
    expect(mockFindById).not.toHaveBeenCalled()
  })

  it("writes what the data source says for a listing that is there, with the ids of the open houses it lists", async () => {
    mockFindWatched.mockResolvedValue([{ property_id: 7, external_id: "L1" }])
    mockFindById.mockResolvedValue(listing("L1", ["L1-100", "L1-200"]))
    mockRefresh.mockResolvedValue(1)

    const result = await listingSyncService.run(NOW)

    expect(mockFindById).toHaveBeenCalledWith("L1")
    expect(mockRefresh).toHaveBeenCalledTimes(1)
    const [id, record, listed, now] = mockRefresh.mock.calls[0]!
    expect(id).toBe(7)
    expect(listed).toEqual(["L1-100", "L1-200"])
    expect(now).toBe(NOW)
    // The snapshot as it is written when a user saves the listing: the price is rounded, and the status is ACTIVE
    expect(record).toMatchObject({ external_id: "L1", source: "domain", price: 800000, status: "ACTIVE", thumbnail_url: "https://example.com/a.jpg" })
    expect(mockMarkOffMarket).not.toHaveBeenCalled()
    expect(result).toEqual({ checked: 1, refreshed: 1, removed: 0, openHousesCancelled: 1, failed: 0, stopped: false })
  })

  it("marks a listing that the data source no longer has, and counts the open houses that were cancelled with it", async () => {
    mockFindWatched.mockResolvedValue([{ property_id: 8, external_id: "L2" }])
    mockFindById.mockResolvedValue(null)
    mockMarkOffMarket.mockResolvedValue(2)

    const result = await listingSyncService.run(NOW)

    expect(mockMarkOffMarket).toHaveBeenCalledWith(8, NOW)
    expect(mockRefresh).not.toHaveBeenCalled()
    expect(result).toEqual({ checked: 1, refreshed: 0, removed: 1, openHousesCancelled: 2, failed: 0, stopped: false })
  })

  it("leaves a listing that could not be checked as it is, moves it to the back, and goes on with the others", async () => {
    mockFindWatched.mockResolvedValue([
      { property_id: 1, external_id: "BAD" },
      { property_id: 2, external_id: "GOOD" },
    ])
    mockFindById.mockImplementation(async (externalId) => {
      if (externalId === "BAD") throw new Error("Domain did not answer")
      return listing("GOOD")
    })
    const errors = jest.spyOn(console, "error").mockImplementation(() => undefined)

    const result = await listingSyncService.run(NOW)

    errors.mockRestore()
    expect(mockRefresh).toHaveBeenCalledTimes(1)
    expect(mockRefresh.mock.calls[0]![0]).toBe(2)
    expect(mockMarkOffMarket).not.toHaveBeenCalled()
    // Moved to the back of the order of the next run, nothing else
    expect(mockTouch).toHaveBeenCalledWith(1, NOW)
    expect(result).toMatchObject({ checked: 2, refreshed: 1, failed: 1, stopped: false })
  })

  it("does not fail when moving a failed listing to the back fails too", async () => {
    mockFindWatched.mockResolvedValue([{ property_id: 1, external_id: "BAD" }])
    mockFindById.mockRejectedValue(new Error("Domain did not answer"))
    mockTouch.mockRejectedValue(new Error("database"))
    const errors = jest.spyOn(console, "error").mockImplementation(() => undefined)

    await expect(listingSyncService.run(NOW)).resolves.toMatchObject({ failed: 1 })

    errors.mockRestore()
  })

  it("stops after too many failures in a row, so that a data source that is down is not asked for every listing", async () => {
    const many = SYNC_MAX_FAILURES * 5
    mockFindWatched.mockResolvedValue(Array.from({ length: many }, (_, index) => ({ property_id: index + 1, external_id: `L${index}` })))
    mockFindById.mockRejectedValue(new Error("Domain is limiting the requests"))
    const errors = jest.spyOn(console, "error").mockImplementation(() => undefined)

    const result = await listingSyncService.run(NOW)

    errors.mockRestore()
    expect(result.stopped).toBe(true)
    expect(result.failed).toBeGreaterThanOrEqual(SYNC_MAX_FAILURES)
    // Some calls were already in flight when the limit was reached, but nowhere near all of the listings
    expect(result.checked).toBeLessThan(many)
    expect(result.checked).toBeLessThanOrEqual(SYNC_MAX_FAILURES + 5)
  })

  it("does not stop for failures that are not in a row", async () => {
    const total = SYNC_MAX_FAILURES * 3
    mockFindWatched.mockResolvedValue(Array.from({ length: total }, (_, index) => ({ property_id: index + 1, external_id: `L${index}` })))
    // Every other listing fails: more failures than the limit in all, but never two in a row
    mockFindById.mockImplementation(async (externalId) => {
      if (Number(externalId.slice(1)) % 2 === 0) throw new Error("Domain did not answer")
      return listing(externalId)
    })
    const errors = jest.spyOn(console, "error").mockImplementation(() => undefined)

    const result = await listingSyncService.run(NOW)

    errors.mockRestore()
    expect(result.stopped).toBe(false)
    expect(result.checked).toBe(total)
    expect(result.failed).toBe(total / 2)
    expect(result.refreshed).toBe(total / 2)
  })

  it("passes an error of the query for the listings on, since no listing could be looked at", async () => {
    mockFindWatched.mockRejectedValue(new Error("database"))

    await expect(listingSyncService.run(NOW)).rejects.toThrow("database")
  })
})
