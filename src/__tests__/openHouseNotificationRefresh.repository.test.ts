import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"

// Prisma is replaced with a fake, so these tests check the queries that are sent, not the database. The
// repository is loaded AFTER the fake is registered (see savedProperty.service.test.ts for why).
// Everything but findSeen has to go through the transaction. They cover the open houses that the data
// source changed; the rest is in openHouseNotification.repository.test.ts.
const mockPropertyUpdate = jest.fn<(args: unknown) => Promise<unknown>>()
const mockOpenHouseCreateMany = jest.fn<(args: unknown) => Promise<{ count: number }>>()
const mockOpenHouseUpdateMany = jest.fn<(args: unknown) => Promise<{ count: number }>>()
const mockOpenHouseFindMany = jest.fn<(args: unknown) => Promise<unknown[]>>()
const mockSavedFindMany = jest.fn<(args: unknown) => Promise<unknown[]>>()
const mockNotificationCreateMany = jest.fn<(args: unknown) => Promise<{ count: number }>>()
// What a user has added to My Open Houses: this must never be touched
const mockUserOpenHouse = jest.fn<(args: unknown) => Promise<unknown>>()

let openHouseNotificationRepository: typeof import("../repositories/openHouseNotification.repository.js").openHouseNotificationRepository

beforeAll(async () => {
  const transaction = {
    property: { update: (args: unknown) => mockPropertyUpdate(args) },
    openHouse: {
      createMany: (args: unknown) => mockOpenHouseCreateMany(args),
      updateMany: (args: unknown) => mockOpenHouseUpdateMany(args),
      findMany: (args: unknown) => mockOpenHouseFindMany(args),
    },
    savedProperty: { findMany: (args: unknown) => mockSavedFindMany(args) },
    notification: { createMany: (args: unknown) => mockNotificationCreateMany(args) },
    userOpenHouse: {
      create: (args: unknown) => mockUserOpenHouse(args),
      createMany: (args: unknown) => mockUserOpenHouse(args),
      upsert: (args: unknown) => mockUserOpenHouse(args),
      update: (args: unknown) => mockUserOpenHouse(args),
      updateMany: (args: unknown) => mockUserOpenHouse(args),
    },
  }

  jest.doMock("../lib/prisma.js", () => ({
    prisma: { $transaction: (run: (tx: typeof transaction) => Promise<unknown>) => run(transaction) },
  }))

  const loaded = await import("../repositories/openHouseNotification.repository.js")
  openHouseNotificationRepository = loaded.openHouseNotificationRepository
})

beforeEach(() => {
  mockPropertyUpdate.mockResolvedValue({})
  mockOpenHouseCreateMany.mockResolvedValue({ count: 1 })
  mockOpenHouseUpdateMany.mockResolvedValue({ count: 1 })
  mockOpenHouseFindMany.mockResolvedValue([])
  mockSavedFindMany.mockResolvedValue([])
  mockNotificationCreateMany.mockResolvedValue({ count: 0 })
})

const NOW = new Date("2026-11-26T00:00:00.000Z")
const HOUR = 60 * 60 * 1000

// An open house as the data source lists it now: moved, and cancelled
const changed = (externalId: string, startsInHours = 48) => ({
  external_id: externalId,
  start_datetime: new Date(NOW.getTime() + startsInHours * HOUR),
  end_datetime: new Date(NOW.getTime() + (startsInHours + 1) * HOUR),
  status: "CANCELLED" as const,
})

// By default nothing is new, and one open house is to be brought in step
const input = (overrides: Record<string, unknown> = {}) => ({
  propertyId: 3,
  records: [] as ReturnType<typeof changed>[],
  updates: [changed("a")],
  notifyExternalIds: [] as string[],
  message: "New open house at 12 Example Street, Brisbane",
  now: NOW,
  ...overrides,
})

describe("openHouseNotificationRepository.recordAndNotify: open houses that changed", () => {
  it("brings the open house of this property in step, and changes only the time and the state", async () => {
    await openHouseNotificationRepository.recordAndNotify(input())

    expect(mockOpenHouseUpdateMany).toHaveBeenCalledTimes(1)
    expect(mockOpenHouseUpdateMany).toHaveBeenCalledWith({
      where: { property_id: 3, external_id: "a" },
      data: {
        start_datetime: changed("a").start_datetime,
        end_datetime: changed("a").end_datetime,
        status: "CANCELLED",
      },
    })
  })

  it("makes one update for each open house that changed, in the order they were given", async () => {
    await openHouseNotificationRepository.recordAndNotify(
      input({ updates: [changed("a"), changed("b", 72)] }),
    )

    const where = mockOpenHouseUpdateMany.mock.calls.map(
      ([args]) => (args as { where: { external_id: string } }).where.external_id,
    )
    expect(where).toEqual(["a", "b"])
  })

  it("makes no update when none changed", async () => {
    await openHouseNotificationRepository.recordAndNotify(input({ updates: [] }))

    expect(mockOpenHouseUpdateMany).not.toHaveBeenCalled()
  })

  it("stores nothing but still notes the time when only an open house was brought in step", async () => {
    await openHouseNotificationRepository.recordAndNotify(input())

    expect(mockOpenHouseCreateMany).not.toHaveBeenCalled()
    expect(mockPropertyUpdate).toHaveBeenCalledWith({
      where: { property_id: 3 },
      data: { open_houses_seen_at: NOW },
    })
  })

  it("tells nobody about an open house that was brought in step", async () => {
    const result = await openHouseNotificationRepository.recordAndNotify(input())

    expect(result).toEqual({ notified: 0 })
    expect(mockSavedFindMany).not.toHaveBeenCalled()
    expect(mockNotificationCreateMany).not.toHaveBeenCalled()
  })

  it("never touches what a user has added to My Open Houses", async () => {
    await openHouseNotificationRepository.recordAndNotify(input())

    expect(mockUserOpenHouse).not.toHaveBeenCalled()
  })

  it("passes an error of an update on, and does not note the time", async () => {
    mockOpenHouseUpdateMany.mockRejectedValue(new Error("boom"))

    await expect(openHouseNotificationRepository.recordAndNotify(input())).rejects.toThrow("boom")
    expect(mockPropertyUpdate).not.toHaveBeenCalled()
  })
})
