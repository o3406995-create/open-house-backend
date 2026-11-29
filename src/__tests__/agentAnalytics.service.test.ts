import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import { AppError } from "../lib/AppError.js"
import { AGENT_ERROR_NO_PROFILE, AGENT_ERROR_TRACKED_NOT_FOUND } from "../constants/agentProperty.js"
import { ANALYTICS_BASIS, type AnalyticsPeriod } from "../constants/agentAnalytics.js"

// The repositories and the access check are replaced with fakes, so these tests never touch the database.
// The mapper and the calculation of the period are the real ones: what leaves the service is what is
// checked. The service is loaded AFTER the fakes are registered (see savedProperty.service.test.ts for why).
const mockRequireAgentId = jest.fn<(userId: number) => Promise<number>>()
const mockFindTracked = jest.fn<(agentId: number, trackedId: number) => Promise<unknown>>()
const mockCountSaves = jest.fn<(propertyId: number, from: Date, to: Date) => Promise<number>>()
const mockCountInterested = jest.fn<(propertyId: number, from: Date, to: Date) => Promise<number>>()
const mockUpcoming = jest.fn<(propertyId: number, now: Date) => Promise<unknown[]>>()
const mockFinished = jest.fn<(propertyId: number, from: Date, now: Date) => Promise<unknown[]>>()
const mockEntryCounts = jest.fn<(ids: number[]) => Promise<Map<number, number>>>()
const mockSaveMoments = jest.fn<(propertyId: number, from: Date, to: Date) => Promise<Date[]>>()
const mockEntryMoments =
  jest.fn<(propertyId: number, from: Date, to: Date) => Promise<{ userId: number; at: Date }[]>>()
const mockSaveCounts = jest.fn<(ids: number[]) => Promise<Map<number, number>>>()
const mockInterestCounts = jest.fn<(ids: number[]) => Promise<Map<number, number>>>()
const mockGetById = jest.fn<(externalId: string) => Promise<unknown>>()
const mockFindById = jest.fn<(externalId: string) => Promise<unknown>>()

let agentAnalyticsService: typeof import("../services/agentAnalytics.service.js").agentAnalyticsService

beforeAll(async () => {
  jest.doMock("../services/agentAccess.service.js", () => ({
    agentAccessService: { requireAgentId: (userId: number) => mockRequireAgentId(userId) },
  }))
  jest.doMock("../repositories/agentAnalytics.repository.js", () => ({
    agentAnalyticsRepository: {
      findTracked: (agentId: number, trackedId: number) => mockFindTracked(agentId, trackedId),
      countSaves: (propertyId: number, from: Date, to: Date) => mockCountSaves(propertyId, from, to),
      countInterestedUsers: (propertyId: number, from: Date, to: Date) =>
        mockCountInterested(propertyId, from, to),
      upcomingOpenHouses: (propertyId: number, now: Date) => mockUpcoming(propertyId, now),
      finishedOpenHouses: (propertyId: number, from: Date, now: Date) => mockFinished(propertyId, from, now),
      entryCounts: (ids: number[]) => mockEntryCounts(ids),
      saveMoments: (propertyId: number, from: Date, to: Date) => mockSaveMoments(propertyId, from, to),
      entryMoments: (propertyId: number, from: Date, to: Date) => mockEntryMoments(propertyId, from, to),
    },
  }))
  jest.doMock("../repositories/propertyInterest.repository.js", () => ({
    propertyInterestRepository: {
      saveCounts: (ids: number[]) => mockSaveCounts(ids),
      interestCounts: (ids: number[]) => mockInterestCounts(ids),
    },
  }))
  jest.doMock("../services/property.service.js", () => ({
    propertyService: {
      getById: (externalId: string) => mockGetById(externalId),
      findById: (externalId: string) => mockFindById(externalId),
    },
  }))

  const loaded = await import("../services/agentAnalytics.service.js")
  agentAnalyticsService = loaded.agentAnalyticsService
})

const USER_ID = 7
const AGENT_ID = 5
const TRACKED_ID = 12
const PROPERTY_ID = 3
const NOW = new Date("2026-11-29T10:00:00.000Z")
const SIX_MONTHS_AGO = new Date("2026-05-29T10:00:00.000Z")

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

const TRACKED = {
  tracked_id: TRACKED_ID,
  agent_id: AGENT_ID,
  property_id: PROPERTY_ID,
  created_at: new Date("2026-11-01T00:00:00.000Z"),
  property: SNAPSHOT,
}

const row = (id: number) => ({
  openhouse_id: id,
  external_id: `mock-1-${id}`,
  start_datetime: new Date("2026-12-01T00:00:00.000Z"),
  end_datetime: new Date("2026-12-01T00:30:00.000Z"),
  status: "SCHEDULED",
})

beforeEach(() => {
  for (const mock of [
    mockRequireAgentId, mockFindTracked, mockCountSaves, mockCountInterested, mockUpcoming,
    mockFinished, mockEntryCounts, mockSaveCounts, mockInterestCounts, mockGetById, mockFindById,
    mockSaveMoments, mockEntryMoments,
  ]) {
    mock.mockReset()
  }

  mockRequireAgentId.mockResolvedValue(AGENT_ID)
  mockFindTracked.mockResolvedValue(TRACKED)
  mockCountSaves.mockResolvedValue(3)
  mockCountInterested.mockResolvedValue(2)
  mockUpcoming.mockResolvedValue([row(1)])
  mockFinished.mockResolvedValue([row(2)])
  mockEntryCounts.mockResolvedValue(new Map([[1, 4], [2, 5]]))
  mockSaveCounts.mockResolvedValue(new Map([[PROPERTY_ID, 10]]))
  mockInterestCounts.mockResolvedValue(new Map([[PROPERTY_ID, 7]]))
  mockSaveMoments.mockResolvedValue([])
  mockEntryMoments.mockResolvedValue([])
})

const get = (period: AnalyticsPeriod = "6m") => agentAnalyticsService.get(USER_ID, TRACKED_ID, period, NOW)

describe("agentAnalyticsService.get: the answer", () => {
  it("answers the figures of the period and of all time, and the text about what they are", async () => {
    const result = await get()

    expect(result.saves).toEqual({ inPeriod: 3, allTime: 10 })
    expect(result.openHouseInterest).toEqual({ inPeriod: 2, allTime: 7 })
    expect(result.basis).toBe(ANALYTICS_BASIS)
    expect([result.trackedId, result.period, result.to]).toEqual([TRACKED_ID, "6m", NOW])
  })

  it("answers the open houses to come and the ones that finished, each with the number of users who added it", async () => {
    const result = await get()

    expect(result.upcoming.map((item) => [item.externalId, item.interestCount])).toEqual([["mock-1-1", 4]])
    expect(result.history.map((item) => [item.externalId, item.interestCount])).toEqual([["mock-1-2", 5]])
  })

  it("finds the profile of the user", async () => {
    await get()

    expect(mockRequireAgentId).toHaveBeenCalledWith(USER_ID)
  })

  it("answers 409 for an account with no profile, and reads nothing", async () => {
    mockRequireAgentId.mockRejectedValue(new AppError(AGENT_ERROR_NO_PROFILE, 409))

    await expect(get()).rejects.toMatchObject({ statusCode: 409, message: AGENT_ERROR_NO_PROFILE })
    expect(mockFindTracked).not.toHaveBeenCalled()
    expect(mockCountSaves).not.toHaveBeenCalled()
  })

  it("asks for the row with this id of the agent that the profile belongs to", async () => {
    await get()

    expect(mockFindTracked).toHaveBeenCalledWith(AGENT_ID, TRACKED_ID)
  })

  it("answers 404 when there is no such row: it does not exist, or it is another agent's, and reads no figure", async () => {
    mockFindTracked.mockResolvedValue(null)

    await expect(get()).rejects.toMatchObject({ statusCode: 404, message: AGENT_ERROR_TRACKED_NOT_FOUND })
    expect(mockCountSaves).not.toHaveBeenCalled()
    expect(mockCountInterested).not.toHaveBeenCalled()
    expect(mockUpcoming).not.toHaveBeenCalled()
    expect(mockEntryCounts).not.toHaveBeenCalled()
  })

  it("counts the saves and the users from the start of the period up to now", async () => {
    await get("6m")

    expect(mockCountSaves).toHaveBeenCalledWith(PROPERTY_ID, SIX_MONTHS_AGO, NOW)
    expect(mockCountInterested).toHaveBeenCalledWith(PROPERTY_ID, SIX_MONTHS_AGO, NOW)
  })

  it.each([
    ["3m", "2026-08-29T10:00:00.000Z"],
    ["6m", "2026-05-29T10:00:00.000Z"],
    ["1y", "2025-11-29T10:00:00.000Z"],
  ] as const)("for %s the period starts on %s", async (period, start) => {
    const result = await get(period)

    expect(result.from.toISOString()).toBe(start)
    expect(result.period).toBe(period)
  })
})

describe("agentAnalyticsService.get: what it asks for", () => {
  it("asks for the figures of all time for this property", async () => {
    await get()

    expect(mockSaveCounts).toHaveBeenCalledWith([PROPERTY_ID])
    expect(mockInterestCounts).toHaveBeenCalledWith([PROPERTY_ID])
  })

  it("asks for the open houses of this property that are to come, and for the ones that finished in the period", async () => {
    await get()

    expect(mockUpcoming).toHaveBeenCalledWith(PROPERTY_ID, NOW)
    expect(mockFinished).toHaveBeenCalledWith(PROPERTY_ID, SIX_MONTHS_AGO, NOW)
  })

  it("asks once for the number of users of the open houses of both lists", async () => {
    await get()

    expect(mockEntryCounts).toHaveBeenCalledTimes(1)
    expect(mockEntryCounts).toHaveBeenCalledWith([1, 2])
  })

  it("answers 0 where there is no figure: nobody saved the property, nobody showed an interest, nobody added an open house", async () => {
    mockSaveCounts.mockResolvedValue(new Map())
    mockInterestCounts.mockResolvedValue(new Map())
    mockEntryCounts.mockResolvedValue(new Map())

    const result = await get()

    expect(result.saves.allTime).toBe(0)
    expect(result.openHouseInterest.allTime).toBe(0)
    expect([...result.upcoming, ...result.history].map((item) => item.interestCount)).toEqual([0, 0])
  })

  it("answers 404 for a property that cannot be matched to an external listing", async () => {
    mockFindTracked.mockResolvedValue({ ...TRACKED, property: { ...SNAPSHOT, source: null } })

    await expect(get()).rejects.toMatchObject({ statusCode: 404, message: AGENT_ERROR_TRACKED_NOT_FOUND })
  })

  it("never asks the data source: everything is read from the database", async () => {
    await get()

    expect(mockGetById).not.toHaveBeenCalled()
    expect(mockFindById).not.toHaveBeenCalled()
  })

  it("passes an error of a figure on", async () => {
    mockCountInterested.mockRejectedValue(new Error("database is down"))

    await expect(get()).rejects.toThrow("database is down")
  })
})

describe("agentAnalyticsService.get: the trend", () => {
  it("asks for the moments of the saves and of the entries of this property in the period", async () => {
    await get("6m")

    expect(mockSaveMoments).toHaveBeenCalledWith(PROPERTY_ID, SIX_MONTHS_AGO, NOW)
    expect(mockEntryMoments).toHaveBeenCalledWith(PROPERTY_ID, SIX_MONTHS_AGO, NOW)
  })

  it.each([
    ["3m", "week", 14],
    ["6m", "week", 27],
    ["1y", "month", 13],
  ] as const)("for %s the trend is by %s, in %i buckets", async (period, granularity, count) => {
    const result = await get(period)

    expect(result.trend.granularity).toBe(granularity)
    expect(result.trend.buckets).toHaveLength(count)
  })

  it("counts the saves in the buckets, and the buckets add up to the number of the period", async () => {
    mockCountSaves.mockResolvedValue(3)
    mockSaveMoments.mockResolvedValue([
      new Date("2026-06-01T00:00:00.000Z"),
      new Date("2026-09-15T00:00:00.000Z"),
      new Date("2026-11-27T00:00:00.000Z"),
    ])

    const result = await get("6m")

    expect(result.trend.buckets.reduce((sum, bucket) => sum + bucket.saves, 0)).toBe(result.saves.inPeriod)
  })

  it("counts each user once in a bucket, however many open houses the user added in it", async () => {
    mockEntryMoments.mockResolvedValue([
      { userId: 1, at: new Date("2026-11-24T00:00:00.000Z") },
      { userId: 1, at: new Date("2026-11-25T00:00:00.000Z") },
      { userId: 2, at: new Date("2026-11-26T00:00:00.000Z") },
    ])

    const result = await get("6m")

    expect(result.trend.buckets[result.trend.buckets.length - 1]?.openHouseInterest).toBe(2)
  })

  it("answers no id of a user", async () => {
    mockEntryMoments.mockResolvedValue([{ userId: 987654, at: new Date("2026-11-24T00:00:00.000Z") }])

    const result = await get("6m")

    expect(JSON.stringify(result)).not.toContain("987654")
  })

  it("reads no moment when there is no such row", async () => {
    mockFindTracked.mockResolvedValue(null)

    await expect(get()).rejects.toMatchObject({ statusCode: 404 })
    expect(mockSaveMoments).not.toHaveBeenCalled()
    expect(mockEntryMoments).not.toHaveBeenCalled()
  })

  it("passes an error of the moments on", async () => {
    mockEntryMoments.mockRejectedValue(new Error("database is down"))

    await expect(get()).rejects.toThrow("database is down")
  })
})
