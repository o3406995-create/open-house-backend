import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { PropertyRecordInput } from "../mappers/propertyRecordMapper.js"

// Prisma is replaced with a fake, so these tests check the queries that are sent and what is done with the rows, not the database. The
// repository is loaded AFTER the fake is registered (see savedProperty.service.test.ts for why). The transaction fake runs the function
// it is given at once, with the fake rows of the transaction.
const mockPropertyUpsert = jest.fn<(args: unknown) => Promise<{ property_id: number }>>()
const mockFindUnique = jest.fn<(args: unknown) => Promise<unknown>>()
const mockCreate = jest.fn<(args: unknown) => Promise<unknown>>()
const mockDeleteMany = jest.fn<(args: unknown) => Promise<{ count: number }>>()
const mockPropertyDelete = jest.fn<(args: unknown) => Promise<unknown>>()
const mockPropertyDeleteMany = jest.fn<(args: unknown) => Promise<unknown>>()

let savedPropertyRepository: typeof import("../repositories/savedProperty.repository.js").savedPropertyRepository

beforeAll(async () => {
  const tx = {
    property: { upsert: (args: unknown) => mockPropertyUpsert(args) },
    savedProperty: {
      findUnique: (args: unknown) => mockFindUnique(args),
      create: (args: unknown) => mockCreate(args),
    },
  }

  jest.doMock("../lib/prisma.js", () => ({
    prisma: {
      $transaction: (run: (transaction: typeof tx) => Promise<unknown>) => run(tx),
      savedProperty: { deleteMany: (args: unknown) => mockDeleteMany(args) },
      property: {
        delete: (args: unknown) => mockPropertyDelete(args),
        deleteMany: (args: unknown) => mockPropertyDeleteMany(args),
      },
    },
  }))

  const loaded = await import("../repositories/savedProperty.repository.js")
  savedPropertyRepository = loaded.savedPropertyRepository
})

beforeEach(() => {
  mockPropertyUpsert.mockReset()
  mockFindUnique.mockReset()
  mockCreate.mockReset()
  mockDeleteMany.mockReset()
  mockPropertyDelete.mockReset()
  mockPropertyDeleteMany.mockReset()
})

const RECORD: PropertyRecordInput = {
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

describe("savedPropertyRepository.saveForUser: a property that is not saved yet", () => {
  beforeEach(() => {
    mockPropertyUpsert.mockResolvedValue({ property_id: 11 })
    mockFindUnique.mockResolvedValue(null)
    mockCreate.mockResolvedValue({ saved_property_id: 5, user_id: 7, property_id: 11 })
  })

  it("creates the row of the user for the property and says that it is new", async () => {
    const result = await savedPropertyRepository.saveForUser(7, RECORD)

    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(mockCreate).toHaveBeenCalledWith({ data: { user_id: 7, property_id: 11 } })
    expect(result).toEqual({
      created: true,
      savedProperty: { saved_property_id: 5, user_id: 7, property_id: 11 },
    })
  })

  it("looks for an existing row of this user and this property (the property that was just stored), nobody else's", async () => {
    await savedPropertyRepository.saveForUser(7, RECORD)

    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { user_id_property_id: { user_id: 7, property_id: 11 } },
    })
  })

  it("stores the snapshot first, found by its source and its id in the source, and refreshes it when it is there already", async () => {
    await savedPropertyRepository.saveForUser(7, RECORD)

    expect(mockPropertyUpsert).toHaveBeenCalledWith({
      where: { source_external_id: { source: "mock", external_id: "mock-1" } },
      create: RECORD,
      update: RECORD,
    })
    expect(mockPropertyUpsert.mock.invocationCallOrder[0]).toBeLessThan(mockCreate.mock.invocationCallOrder[0] ?? 0)
  })

  it("keeps two listings with the same id in different sources apart", async () => {
    await savedPropertyRepository.saveForUser(7, { ...RECORD, source: "domain" })

    expect(mockPropertyUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { source_external_id: { source: "domain", external_id: "mock-1" } } }),
    )
  })
})

describe("savedPropertyRepository.saveForUser: a property that is saved already (duplicate prevention)", () => {
  const EXISTING = { saved_property_id: 5, user_id: 7, property_id: 11 }

  beforeEach(() => {
    mockPropertyUpsert.mockResolvedValue({ property_id: 11 })
    mockFindUnique.mockResolvedValue(EXISTING)
  })

  it("creates no second row and answers the one that is there, as not new", async () => {
    const result = await savedPropertyRepository.saveForUser(7, RECORD)

    expect(mockCreate).not.toHaveBeenCalled()
    expect(result).toEqual({ created: false, savedProperty: EXISTING })
  })

  it("still refreshes the snapshot of the property", async () => {
    await savedPropertyRepository.saveForUser(7, RECORD)

    expect(mockPropertyUpsert).toHaveBeenCalledTimes(1)
  })
})

describe("savedPropertyRepository.saveForUser: when the database fails", () => {
  it("does not hide the error of the snapshot, and creates nothing", async () => {
    const error = new Error("connection lost")
    mockPropertyUpsert.mockRejectedValue(error)

    await expect(savedPropertyRepository.saveForUser(7, RECORD)).rejects.toBe(error)

    expect(mockFindUnique).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it("lets the error of a lost race through (the service retries on it)", async () => {
    const error = Object.assign(new Error("Unique constraint failed"), { code: "P2002" })
    mockPropertyUpsert.mockResolvedValue({ property_id: 11 })
    mockFindUnique.mockResolvedValue(null)
    mockCreate.mockRejectedValue(error)

    await expect(savedPropertyRepository.saveForUser(7, RECORD)).rejects.toBe(error)
  })
})

describe("savedPropertyRepository.deleteForUser: the ownership rule", () => {
  it("deletes only a row with this id AND this user, so another user's row can never match", async () => {
    mockDeleteMany.mockResolvedValue({ count: 1 })

    await savedPropertyRepository.deleteForUser(7, 5)

    expect(mockDeleteMany).toHaveBeenCalledTimes(1)
    expect(mockDeleteMany).toHaveBeenCalledWith({ where: { saved_property_id: 5, user_id: 7 } })
  })

  it.each([[1], [0]])("answers how many rows were deleted (%i)", async (count) => {
    mockDeleteMany.mockResolvedValue({ count })

    expect(await savedPropertyRepository.deleteForUser(7, 5)).toBe(count)
  })

  it("never deletes the property itself, because other users may have saved it too", async () => {
    mockDeleteMany.mockResolvedValue({ count: 1 })

    await savedPropertyRepository.deleteForUser(7, 5)

    expect(mockPropertyDelete).not.toHaveBeenCalled()
    expect(mockPropertyDeleteMany).not.toHaveBeenCalled()
  })
})
