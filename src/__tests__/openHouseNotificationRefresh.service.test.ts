import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { OpenHouseDTO } from "../types/property.js"

// The repository is replaced with a fake, so these tests never touch the database. The service is loaded
// AFTER the fake is registered (see savedProperty.service.test.ts for why). They cover what is done with
// an open house that is stored and that the data source lists again with another time or state; the rest
// of the service is in openHouseNotification.service.test.ts.
const mockFindSeen = jest.fn<(source: string, externalId: string) => Promise<unknown>>()
const mockRecordAndNotify = jest.fn<(input: unknown) => Promise<{ notified: number }>>()

let openHouseNotificationService: typeof import("../services/openHouseNotification.service.js").openHouseNotificationService

beforeAll(async () => {
  jest.doMock("../repositories/openHouseNotification.repository.js", () => ({
    openHouseNotificationRepository: {
      findSeen: (source: string, externalId: string) => mockFindSeen(source, externalId),
      recordAndNotify: (input: unknown) => mockRecordAndNotify(input),
    },
  }))

  const loaded = await import("../services/openHouseNotification.service.js")
  openHouseNotificationService = loaded.openHouseNotificationService
})

beforeEach(() => {
  mockRecordAndNotify.mockResolvedValue({ notified: 0 })
  // The service writes one line when it records something
  jest.spyOn(console, "info").mockImplementation(() => undefined)
})

const NOW = new Date("2026-11-26T00:00:00.000Z")
const HOUR = 60 * 60 * 1000
const SEEN = new Date("2026-11-20T00:00:00.000Z")
const LISTING = { source: "mock", externalId: "mock-1" }

// An open house as the data source lists it
function openHouse(
  externalId: string,
  options: { status?: OpenHouseDTO["status"]; startsInHours?: number; endsInHours?: number } = {},
): OpenHouseDTO {
  const { status = "SCHEDULED", startsInHours = 24, endsInHours = 25 } = options

  return {
    externalId,
    startDatetime: new Date(NOW.getTime() + startsInHours * HOUR),
    endDatetime: new Date(NOW.getTime() + endsInHours * HOUR),
    status,
  }
}

// An open house as it is stored: the same as what openHouse() lists, unless it is told otherwise
function stored(
  external_id: string | null,
  overrides: Partial<{ start_datetime: Date; end_datetime: Date; status: string }> = {},
) {
  return {
    external_id,
    start_datetime: new Date(NOW.getTime() + 24 * HOUR),
    end_datetime: new Date(NOW.getTime() + 25 * HOUR),
    status: "SCHEDULED",
    ...overrides,
  }
}

function known(seenAt: Date | null, rows: ReturnType<typeof stored>[]) {
  return { property_id: 3, address: "12 Example Street, Brisbane", open_houses_seen_at: seenAt, openHouses: rows }
}

interface SentInput {
  records: { external_id: string }[]
  updates: { external_id: string; start_datetime: Date; end_datetime: Date; status: string }[]
  notifyExternalIds: string[]
}

const sent = () => mockRecordAndNotify.mock.calls[0]?.[0] as SentInput
const ids = (rows: { external_id: string }[]) => rows.map((row) => row.external_id)
const moved = (externalId: string) => openHouse(externalId, { startsInHours: 48, endsInHours: 49 })
const record = (listed: OpenHouseDTO[]) =>
  openHouseNotificationService.recordOpenHouses(LISTING, listed, NOW)

describe("openHouseNotificationService.recordOpenHouses: an open house that the data source changed", () => {
  it("brings it in step, and tells nobody", async () => {
    mockFindSeen.mockResolvedValue(known(SEEN, [stored("a")]))

    const result = await record([moved("a")])

    expect(result).toEqual({ baseline: false, recorded: 0, updated: 1, notified: 0 })
    expect(sent().records).toEqual([])
    expect(sent().notifyExternalIds).toEqual([])
    expect(sent().updates).toEqual([
      {
        external_id: "a",
        start_datetime: new Date(NOW.getTime() + 48 * HOUR),
        end_datetime: new Date(NOW.getTime() + 49 * HOUR),
        status: "SCHEDULED",
      },
    ])
  })

  it("brings it in step when only the end is another", async () => {
    mockFindSeen.mockResolvedValue(known(SEEN, [stored("a")]))

    const result = await record([openHouse("a", { endsInHours: 26 })])

    expect(result).toEqual({ baseline: false, recorded: 0, updated: 1, notified: 0 })
    expect(ids(sent().updates)).toEqual(["a"])
    expect(sent().notifyExternalIds).toEqual([])
  })

  it.each(["CANCELLED", "COMPLETED"] as const)("brings it in step when it is now %s", async (status) => {
    mockFindSeen.mockResolvedValue(known(SEEN, [stored("a")]))

    const result = await record([openHouse("a", { status })])

    expect(result.updated).toBe(1)
    expect(sent().updates[0]?.status).toBe(status)
  })

  it("brings it in step when it was cancelled and is scheduled again, and tells nobody", async () => {
    mockFindSeen.mockResolvedValue(known(SEEN, [stored("a", { status: "CANCELLED" })]))

    const result = await record([openHouse("a")])

    expect(result.updated).toBe(1)
    expect(sent().updates[0]?.status).toBe("SCHEDULED")
    expect(sent().notifyExternalIds).toEqual([])
  })

  it("brings in step only the ones that changed", async () => {
    mockFindSeen.mockResolvedValue(known(SEEN, [stored("a"), stored("b")]))

    const result = await record([moved("a"), openHouse("b")])

    expect(result.updated).toBe(1)
    expect(ids(sent().updates)).toEqual(["a"])
    expect(sent().notifyExternalIds).toEqual([])
  })
})

describe("openHouseNotificationService.recordOpenHouses: changed and new ones together", () => {
  it("stores a new one and brings a changed one in step in the same reading", async () => {
    mockFindSeen.mockResolvedValue(known(SEEN, [stored("a")]))
    mockRecordAndNotify.mockResolvedValue({ notified: 2 })

    const result = await record([moved("a"), openHouse("b")])

    expect(result).toEqual({ baseline: false, recorded: 1, updated: 1, notified: 2 })
    expect(ids(sent().records)).toEqual(["b"])
    expect(ids(sent().updates)).toEqual(["a"])
    expect(sent().notifyExternalIds).toEqual(["b"])
  })

  it("does not match a stored open house that has no id to one that is listed", async () => {
    mockFindSeen.mockResolvedValue(known(SEEN, [stored(null, { start_datetime: new Date(0) })]))

    const result = await record([openHouse("a")])

    expect(result).toEqual({ baseline: false, recorded: 1, updated: 0, notified: 0 })
    expect(sent().updates).toEqual([])
  })

  it("the first time, brings a stored one in step as well, and tells nobody", async () => {
    mockFindSeen.mockResolvedValue(known(null, [stored("a")]))

    const result = await record([moved("a"), openHouse("b")])

    expect(result).toEqual({ baseline: true, recorded: 1, updated: 1, notified: 0 })
    expect(ids(sent().updates)).toEqual(["a"])
    expect(sent().notifyExternalIds).toEqual([])
  })

  it("writes the number that were brought in step to the log", async () => {
    mockFindSeen.mockResolvedValue(known(SEEN, [stored("a")]))

    await record([moved("a")])

    expect(console.info).toHaveBeenCalledWith("open house notifications", expect.stringContaining('"updated":1'))
  })

  it("writes nothing when the data source lists them as they are stored", async () => {
    mockFindSeen.mockResolvedValue(known(SEEN, [stored("a"), stored("b")]))

    const result = await record([openHouse("a"), openHouse("b")])

    expect(result).toEqual({ baseline: false, recorded: 0, updated: 0, notified: 0 })
    expect(mockRecordAndNotify).not.toHaveBeenCalled()
  })
})
