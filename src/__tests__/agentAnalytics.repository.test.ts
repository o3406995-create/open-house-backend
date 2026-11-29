import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import { ANALYTICS_HISTORY_LIMIT, ANALYTICS_UPCOMING_LIMIT } from "../constants/agentAnalytics.js"

// Prisma is replaced with a fake, so these tests check what is asked of the database and what is done with
// the answers. The repository is loaded AFTER the fake is registered (see savedProperty.service.test.ts for
// why).
type Call = (args: unknown) => Promise<unknown>

const mockFindFirst = jest.fn<Call>()
const mockSavedCount = jest.fn<Call>()
const mockEntryGroupBy = jest.fn<Call>()
const mockOpenHouseFindMany = jest.fn<Call>()

let agentAnalyticsRepository: typeof import("../repositories/agentAnalytics.repository.js").agentAnalyticsRepository

beforeAll(async () => {
  jest.doMock("../lib/prisma.js", () => ({
    prisma: {
      agentTrackedProperty: { findFirst: (args: unknown) => mockFindFirst(args) },
      savedProperty: { count: (args: unknown) => mockSavedCount(args) },
      userOpenHouse: { groupBy: (args: unknown) => mockEntryGroupBy(args) },
      openHouse: { findMany: (args: unknown) => mockOpenHouseFindMany(args) },
    },
  }))

  const loaded = await import("../repositories/agentAnalytics.repository.js")
  agentAnalyticsRepository = loaded.agentAnalyticsRepository
})

const FROM = new Date("2026-05-29T10:00:00.000Z")
const TO = new Date("2026-11-29T10:00:00.000Z")
// The only columns of an open house that may be read
const SELECT = { openhouse_id: true, external_id: true, start_datetime: true, end_datetime: true, status: true }

beforeEach(() => {
  mockFindFirst.mockReset()
  mockSavedCount.mockReset()
  mockEntryGroupBy.mockReset()
  mockOpenHouseFindMany.mockReset()

  mockFindFirst.mockResolvedValue({ tracked_id: 12 })
  mockSavedCount.mockResolvedValue(4)
  mockEntryGroupBy.mockResolvedValue([])
  mockOpenHouseFindMany.mockResolvedValue([])
})

describe("agentAnalyticsRepository.findTracked", () => {
  it("asks for the row with this id, only when it belongs to this agent, with the snapshot of its property", async () => {
    await agentAnalyticsRepository.findTracked(5, 12)

    expect(mockFindFirst).toHaveBeenCalledWith({
      where: { tracked_id: 12, agent_id: 5 },
      include: { property: true },
    })
  })

  it("answers the row", async () => {
    await expect(agentAnalyticsRepository.findTracked(5, 12)).resolves.toEqual({ tracked_id: 12 })
  })

  it("answers null when there is none: it does not exist, or it belongs to another agent", async () => {
    mockFindFirst.mockResolvedValue(null)

    await expect(agentAnalyticsRepository.findTracked(5, 12)).resolves.toBeNull()
  })
})

describe("agentAnalyticsRepository.countSaves", () => {
  it("counts the saves of this property in the period, both ends included", async () => {
    await agentAnalyticsRepository.countSaves(3, FROM, TO)

    expect(mockSavedCount).toHaveBeenCalledWith({
      where: { property_id: 3, saved_at: { gte: FROM, lte: TO } },
    })
  })

  it("answers the number", async () => {
    await expect(agentAnalyticsRepository.countSaves(3, FROM, TO)).resolves.toBe(4)
  })
})

describe("agentAnalyticsRepository.countInterestedUsers", () => {
  it("groups the entries of the open houses of this property in the period by user", async () => {
    await agentAnalyticsRepository.countInterestedUsers(3, FROM, TO)

    expect(mockEntryGroupBy).toHaveBeenCalledWith({
      by: ["user_id"],
      where: { openHouse: { property_id: 3 }, created_at: { gte: FROM, lte: TO } },
    })
  })

  it("answers how many different users there are", async () => {
    mockEntryGroupBy.mockResolvedValue([{ user_id: 1 }, { user_id: 2 }, { user_id: 9 }])

    await expect(agentAnalyticsRepository.countInterestedUsers(3, FROM, TO)).resolves.toBe(3)
  })

  it("answers 0 when nobody did", async () => {
    await expect(agentAnalyticsRepository.countInterestedUsers(3, FROM, TO)).resolves.toBe(0)
  })
})

describe("agentAnalyticsRepository.upcomingOpenHouses", () => {
  it("asks for the open houses of this property that are scheduled, not finished and have an id, earliest first", async () => {
    await agentAnalyticsRepository.upcomingOpenHouses(3, TO)

    expect(mockOpenHouseFindMany).toHaveBeenCalledWith({
      where: { property_id: 3, status: "SCHEDULED", end_datetime: { gt: TO }, external_id: { not: null } },
      select: SELECT,
      orderBy: [{ start_datetime: "asc" }, { openhouse_id: "asc" }],
      take: ANALYTICS_UPCOMING_LIMIT,
    })
  })

  it("answers what the query answers", async () => {
    const rows = [{ openhouse_id: 7 }]
    mockOpenHouseFindMany.mockResolvedValue(rows)

    await expect(agentAnalyticsRepository.upcomingOpenHouses(3, TO)).resolves.toEqual(rows)
  })
})

describe("agentAnalyticsRepository.finishedOpenHouses", () => {
  it("asks for the open houses of this property that finished in the period, the latest first", async () => {
    await agentAnalyticsRepository.finishedOpenHouses(3, FROM, TO)

    expect(mockOpenHouseFindMany).toHaveBeenCalledWith({
      where: { property_id: 3, end_datetime: { gte: FROM, lte: TO }, external_id: { not: null } },
      select: SELECT,
      orderBy: [{ start_datetime: "desc" }, { openhouse_id: "desc" }],
      take: ANALYTICS_HISTORY_LIMIT,
    })
  })

  it("answers what the query answers", async () => {
    const rows = [{ openhouse_id: 8 }]
    mockOpenHouseFindMany.mockResolvedValue(rows)

    await expect(agentAnalyticsRepository.finishedOpenHouses(3, FROM, TO)).resolves.toEqual(rows)
  })
})

describe("agentAnalyticsRepository.entryCounts", () => {
  it("counts the entries of the open houses that were asked for, by open house", async () => {
    await agentAnalyticsRepository.entryCounts([7, 8])

    expect(mockEntryGroupBy).toHaveBeenCalledWith({
      by: ["openhouse_id"],
      where: { openhouse_id: { in: [7, 8] } },
      _count: { _all: true },
    })
  })

  it("answers how many users added each one, and has no entry for one that nobody added", async () => {
    mockEntryGroupBy.mockResolvedValue([{ openhouse_id: 7, _count: { _all: 3 } }])

    await expect(agentAnalyticsRepository.entryCounts([7, 8])).resolves.toEqual(new Map([[7, 3]]))
  })

  it("asks nothing when there are no open houses", async () => {
    await expect(agentAnalyticsRepository.entryCounts([])).resolves.toEqual(new Map())
    expect(mockEntryGroupBy).not.toHaveBeenCalled()
  })
})
