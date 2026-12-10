import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { PropertyRecordInput } from "../mappers/propertyRecordMapper.js"

// Prisma is replaced with a fake, so these tests check the queries that are sent, not the database (the database itself is
// covered by src/__integration__/listingSync.int.test.ts). The repository is loaded AFTER the fake is registered (see
// savedProperty.service.test.ts for why).
const mockFindMany = jest.fn<(args: unknown) => Promise<unknown[]>>()
const mockPropertyUpdate = jest.fn<(args: unknown) => Promise<unknown>>()
const mockOpenHouseUpdateMany = jest.fn<(args: unknown) => Promise<{ count: number }>>()
// What a user has added to My Open Houses, and what is written for a user: the sync must never write to them
const mockForbiddenWrite = jest.fn<(args: unknown) => Promise<unknown>>()

let listingSyncRepository: typeof import("../repositories/listingSync.repository.js").listingSyncRepository

beforeAll(async () => {
  const tx = {
    property: { update: (args: unknown) => mockPropertyUpdate(args) },
    openHouse: { updateMany: (args: unknown) => mockOpenHouseUpdateMany(args) },
    userOpenHouse: forbidden(),
    savedProperty: forbidden(),
    notification: forbidden(),
    note: forbidden(),
  }

  jest.doMock("../lib/prisma.js", () => ({
    prisma: {
      property: {
        findMany: (args: unknown) => mockFindMany(args),
        update: (args: unknown) => mockPropertyUpdate(args),
      },
      $transaction: async (run: (client: typeof tx) => Promise<unknown>) => run(tx),
    },
  }))

  const loaded = await import("../repositories/listingSync.repository.js")
  listingSyncRepository = loaded.listingSyncRepository
})

function forbidden() {
  return {
    create: (args: unknown) => mockForbiddenWrite(args),
    createMany: (args: unknown) => mockForbiddenWrite(args),
    update: (args: unknown) => mockForbiddenWrite(args),
    updateMany: (args: unknown) => mockForbiddenWrite(args),
    upsert: (args: unknown) => mockForbiddenWrite(args),
    delete: (args: unknown) => mockForbiddenWrite(args),
    deleteMany: (args: unknown) => mockForbiddenWrite(args),
  }
}

beforeEach(() => {
  for (const fake of [mockFindMany, mockPropertyUpdate, mockOpenHouseUpdateMany, mockForbiddenWrite]) fake.mockReset()
  mockFindMany.mockResolvedValue([])
  mockPropertyUpdate.mockResolvedValue({})
  mockOpenHouseUpdateMany.mockResolvedValue({ count: 0 })
})

const NOW = new Date("2026-12-10T00:00:00.000Z")

const RECORD: PropertyRecordInput = {
  external_id: "L1",
  source: "domain",
  address: "1 Test Street",
  suburb: "Brisbane",
  state: "QLD",
  postcode: "4000",
  price: 800000,
  display_price: "$800,000",
  bedrooms: 3,
  bathrooms: 2,
  property_type: "House",
  latitude: -27.47,
  longitude: 153.02,
  description: null,
  listing_url: null,
  thumbnail_url: null,
  status: "ACTIVE",
}

describe("listingSyncRepository.findWatched", () => {
  it("asks for the listings of one source that a user saved, a user added an open house of, or an agent follows", async () => {
    await listingSyncRepository.findWatched("domain", 50)

    const args = mockFindMany.mock.calls[0]![0] as { where: { source: string; OR: unknown[] }; take: number }
    expect(args.where.source).toBe("domain")
    expect(args.where.OR).toEqual([
      { savedBy: { some: {} } },
      { openHouses: { some: { userOpenHouses: { some: {} } } } },
      { trackedByAgents: { some: {} } },
    ])
    expect(args.take).toBe(50)
  })

  it("puts the listings that were written longest ago first, and reads nothing but the ids", async () => {
    await listingSyncRepository.findWatched("domain", 10)

    expect(mockFindMany.mock.calls[0]![0]).toMatchObject({
      orderBy: [{ updated_at: "asc" }, { property_id: "asc" }],
      select: { property_id: true, external_id: true },
    })
  })
})

describe("listingSyncRepository.refresh", () => {
  it("writes the snapshot of the listing, without its key, to the row of the property", async () => {
    await listingSyncRepository.refresh(7, RECORD, ["L1-1"], NOW)

    const args = mockPropertyUpdate.mock.calls[0]![0] as { where: unknown; data: Record<string, unknown> }
    expect(args.where).toEqual({ property_id: 7 })
    expect(args.data).toMatchObject({ address: "1 Test Street", price: 800000, status: "ACTIVE" })
    expect(args.data).not.toHaveProperty("external_id")
    expect(args.data).not.toHaveProperty("source")
  })

  it("cancels only the open houses that are scheduled, still to come and no longer listed, and says how many", async () => {
    mockOpenHouseUpdateMany.mockResolvedValue({ count: 2 })

    const cancelled = await listingSyncRepository.refresh(7, RECORD, ["L1-1", "L1-2"], NOW)

    expect(cancelled).toBe(2)
    expect(mockOpenHouseUpdateMany).toHaveBeenCalledWith({
      where: {
        property_id: 7,
        status: "SCHEDULED",
        start_datetime: { gt: NOW },
        external_id: { notIn: ["L1-1", "L1-2"] },
      },
      data: { status: "CANCELLED" },
    })
  })

  it("never writes to My Open Houses, the saved properties, the notifications or the notes", async () => {
    await listingSyncRepository.refresh(7, RECORD, [], NOW)
    await listingSyncRepository.markOffMarket(7, NOW)

    expect(mockForbiddenWrite).not.toHaveBeenCalled()
  })
})

describe("listingSyncRepository.markOffMarket", () => {
  it("marks the property off the market and keeps the row", async () => {
    await listingSyncRepository.markOffMarket(8, NOW)

    expect(mockPropertyUpdate).toHaveBeenCalledWith({ where: { property_id: 8 }, data: { status: "OFF_MARKET" } })
  })

  it("cancels every open house that is scheduled and still to come, whatever the data source listed, and says how many", async () => {
    mockOpenHouseUpdateMany.mockResolvedValue({ count: 3 })

    const cancelled = await listingSyncRepository.markOffMarket(8, NOW)

    expect(cancelled).toBe(3)
    expect(mockOpenHouseUpdateMany).toHaveBeenCalledWith({
      where: { property_id: 8, status: "SCHEDULED", start_datetime: { gt: NOW } },
      data: { status: "CANCELLED" },
    })
  })
})

describe("listingSyncRepository.touch", () => {
  it("writes the time and nothing else", async () => {
    await listingSyncRepository.touch(9, NOW)

    expect(mockPropertyUpdate).toHaveBeenCalledWith({ where: { property_id: 9 }, data: { updated_at: NOW } })
  })
})
