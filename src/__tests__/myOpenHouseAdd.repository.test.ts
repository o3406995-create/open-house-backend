import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { PropertyRecordInput } from "../mappers/propertyRecordMapper.js"
import type { OpenHouseRecordInput } from "../mappers/openHouseRecordMapper.js"

// Prisma is replaced with a fake, so these tests check the queries that are sent and what is done with the rows, not the database. The
// repository is loaded AFTER the fake is registered (see savedProperty.service.test.ts for why). The transaction fake runs the function
// it is given at once, with the fake rows of the transaction. What is done to an entry afterwards (mark attended, remove, the list)
// is in myOpenHouse.repository.test.ts.
const mockPropertyUpsert = jest.fn<(args: unknown) => Promise<{ property_id: number }>>()
const mockOpenHouseUpsert = jest.fn<(args: unknown) => Promise<{ openhouse_id: number }>>()
const mockFindUnique = jest.fn<(args: unknown) => Promise<unknown>>()
const mockCreate = jest.fn<(args: unknown) => Promise<unknown>>()

let myOpenHouseRepository: typeof import("../repositories/myOpenHouse.repository.js").myOpenHouseRepository

beforeAll(async () => {
  const tx = {
    property: { upsert: (args: unknown) => mockPropertyUpsert(args) },
    openHouse: { upsert: (args: unknown) => mockOpenHouseUpsert(args) },
    userOpenHouse: {
      findUnique: (args: unknown) => mockFindUnique(args),
      create: (args: unknown) => mockCreate(args),
    },
  }

  jest.doMock("../lib/prisma.js", () => ({
    prisma: { $transaction: (run: (transaction: typeof tx) => Promise<unknown>) => run(tx) },
  }))

  const loaded = await import("../repositories/myOpenHouse.repository.js")
  myOpenHouseRepository = loaded.myOpenHouseRepository
})

beforeEach(() => {
  mockPropertyUpsert.mockReset()
  mockOpenHouseUpsert.mockReset()
  mockFindUnique.mockReset()
  mockCreate.mockReset()
})

const PROPERTY: PropertyRecordInput = {
  external_id: "mock-1",
  source: "mock",
  address: "12 Example Street, Brisbane",
  suburb: "Brisbane",
  state: "QLD",
  postcode: "4000",
  price: 650000,
  display_price: "$650,000",
  bedrooms: 3,
  bathrooms: 2,
  property_type: "House",
  latitude: -27.4698,
  longitude: 153.0251,
  description: null,
  listing_url: null,
  thumbnail_url: null,
  status: "ACTIVE",
}

const OPEN_HOUSE: OpenHouseRecordInput = {
  external_id: "mock-1-1",
  start_datetime: new Date("2026-12-12T00:00:00.000Z"),
  end_datetime: new Date("2026-12-12T01:00:00.000Z"),
  status: "SCHEDULED",
}

describe("myOpenHouseRepository.addForUser: an open house that is not on the list yet", () => {
  beforeEach(() => {
    mockPropertyUpsert.mockResolvedValue({ property_id: 11 })
    mockOpenHouseUpsert.mockResolvedValue({ openhouse_id: 21 })
    mockFindUnique.mockResolvedValue(null)
    mockCreate.mockResolvedValue({ user_openHouse_id: 5, user_id: 7, openhouse_id: 21 })
  })

  it("creates the row of the user for the open house and says that it is new", async () => {
    const result = await myOpenHouseRepository.addForUser(7, PROPERTY, OPEN_HOUSE)

    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(mockCreate).toHaveBeenCalledWith({ data: { user_id: 7, openhouse_id: 21 } })
    expect(result).toEqual({
      created: true,
      userOpenHouse: { user_openHouse_id: 5, user_id: 7, openhouse_id: 21 },
    })
  })

  it("looks for an existing row of this user and this open house, nobody else's", async () => {
    await myOpenHouseRepository.addForUser(7, PROPERTY, OPEN_HOUSE)

    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { user_id_openhouse_id: { user_id: 7, openhouse_id: 21 } },
    })
  })

  it("stores the property first, found by its source and its id in the source, and refreshes it when it is there already", async () => {
    await myOpenHouseRepository.addForUser(7, PROPERTY, OPEN_HOUSE)

    expect(mockPropertyUpsert).toHaveBeenCalledWith({
      where: { source_external_id: { source: "mock", external_id: "mock-1" } },
      create: PROPERTY,
      update: PROPERTY,
    })
  })

  it("stores the open house under that property (its id is only unique within the property), and refreshes it", async () => {
    await myOpenHouseRepository.addForUser(7, PROPERTY, OPEN_HOUSE)

    expect(mockOpenHouseUpsert).toHaveBeenCalledWith({
      where: { property_id_external_id: { property_id: 11, external_id: "mock-1-1" } },
      create: { ...OPEN_HOUSE, property_id: 11 },
      update: OPEN_HOUSE,
    })
  })

  it("does the three steps in order: the property, then the open house, then the row of the user", async () => {
    await myOpenHouseRepository.addForUser(7, PROPERTY, OPEN_HOUSE)

    const order = [mockPropertyUpsert, mockOpenHouseUpsert, mockCreate].map((mock) => mock.mock.invocationCallOrder[0] ?? 0)
    expect(order[0]).toBeLessThan(order[1] ?? 0)
    expect(order[1]).toBeLessThan(order[2] ?? 0)
  })
})

describe("myOpenHouseRepository.addForUser: an open house that is on the list already (duplicate prevention)", () => {
  const EXISTING = { user_openHouse_id: 5, user_id: 7, openhouse_id: 21 }

  beforeEach(() => {
    mockPropertyUpsert.mockResolvedValue({ property_id: 11 })
    mockOpenHouseUpsert.mockResolvedValue({ openhouse_id: 21 })
    mockFindUnique.mockResolvedValue(EXISTING)
  })

  it("creates no second row and answers the one that is there, as not new", async () => {
    const result = await myOpenHouseRepository.addForUser(7, PROPERTY, OPEN_HOUSE)

    expect(mockCreate).not.toHaveBeenCalled()
    expect(result).toEqual({ created: false, userOpenHouse: EXISTING })
  })

  it("keeps the state of the entry: nothing of it is written again", async () => {
    // An entry that was marked attended stays attended when the same open house is added again
    mockFindUnique.mockResolvedValue({ ...EXISTING, status: "ATTENDED" })

    const result = await myOpenHouseRepository.addForUser(7, PROPERTY, OPEN_HOUSE)

    expect(result.userOpenHouse).toMatchObject({ status: "ATTENDED" })
    expect(mockCreate).not.toHaveBeenCalled()
  })
})

describe("myOpenHouseRepository.addForUser: when the database fails", () => {
  it("does not hide the error of the property, and goes no further", async () => {
    const error = new Error("connection lost")
    mockPropertyUpsert.mockRejectedValue(error)

    await expect(myOpenHouseRepository.addForUser(7, PROPERTY, OPEN_HOUSE)).rejects.toBe(error)

    expect(mockOpenHouseUpsert).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it("lets the error of a lost race through (the service retries on it)", async () => {
    const error = Object.assign(new Error("Unique constraint failed"), { code: "P2002" })
    mockPropertyUpsert.mockResolvedValue({ property_id: 11 })
    mockOpenHouseUpsert.mockResolvedValue({ openhouse_id: 21 })
    mockFindUnique.mockResolvedValue(null)
    mockCreate.mockRejectedValue(error)

    await expect(myOpenHouseRepository.addForUser(7, PROPERTY, OPEN_HOUSE)).rejects.toBe(error)
  })
})
