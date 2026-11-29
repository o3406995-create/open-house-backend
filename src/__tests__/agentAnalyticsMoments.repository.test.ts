import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"

// Prisma is replaced with a fake, so these tests check what is asked of the database and what is done with the
// answers. The repository is loaded AFTER the fake is registered (see savedProperty.service.test.ts for why).
// They cover the two queries that the trend is made from; the rest is in agentAnalytics.repository.test.ts.
type Call = (args: unknown) => Promise<unknown>

const mockSavedFindMany = jest.fn<Call>()
const mockEntryFindMany = jest.fn<Call>()

let agentAnalyticsRepository: typeof import("../repositories/agentAnalytics.repository.js").agentAnalyticsRepository

beforeAll(async () => {
  jest.doMock("../lib/prisma.js", () => ({
    prisma: {
      savedProperty: { findMany: (args: unknown) => mockSavedFindMany(args) },
      userOpenHouse: { findMany: (args: unknown) => mockEntryFindMany(args) },
    },
  }))

  const loaded = await import("../repositories/agentAnalytics.repository.js")
  agentAnalyticsRepository = loaded.agentAnalyticsRepository
})

const FROM = new Date("2026-05-29T10:00:00.000Z")
const TO = new Date("2026-11-29T10:00:00.000Z")
const MOMENT = new Date("2026-08-01T00:00:00.000Z")
const OTHER = new Date("2026-09-01T00:00:00.000Z")

beforeEach(() => {
  mockSavedFindMany.mockReset()
  mockEntryFindMany.mockReset()

  mockSavedFindMany.mockResolvedValue([])
  mockEntryFindMany.mockResolvedValue([])
})

describe("agentAnalyticsRepository.saveMoments", () => {
  it("asks for the saves of this property in the period, both ends included, and for nothing but the moment", async () => {
    await agentAnalyticsRepository.saveMoments(3, FROM, TO)

    expect(mockSavedFindMany).toHaveBeenCalledWith({
      where: { property_id: 3, saved_at: { gte: FROM, lte: TO } },
      select: { saved_at: true },
    })
  })

  it("answers the moments", async () => {
    mockSavedFindMany.mockResolvedValue([{ saved_at: MOMENT }, { saved_at: OTHER }])

    await expect(agentAnalyticsRepository.saveMoments(3, FROM, TO)).resolves.toEqual([MOMENT, OTHER])
  })

  it("answers nothing but the moments, even if a row has more", async () => {
    mockSavedFindMany.mockResolvedValue([{ saved_at: MOMENT, user_id: 9 }])

    await expect(agentAnalyticsRepository.saveMoments(3, FROM, TO)).resolves.toEqual([MOMENT])
  })

  it("passes an error on", async () => {
    mockSavedFindMany.mockRejectedValue(new Error("boom"))

    await expect(agentAnalyticsRepository.saveMoments(3, FROM, TO)).rejects.toThrow("boom")
  })
})

describe("agentAnalyticsRepository.entryMoments", () => {
  it("asks for the entries in My Open Houses of the open houses of this property in the period, both ends included", async () => {
    await agentAnalyticsRepository.entryMoments(3, FROM, TO)

    expect(mockEntryFindMany).toHaveBeenCalledWith({
      where: { openHouse: { property_id: 3 }, created_at: { gte: FROM, lte: TO } },
      select: { user_id: true, created_at: true },
    })
  })

  it("answers who and when", async () => {
    mockEntryFindMany.mockResolvedValue([
      { user_id: 4, created_at: MOMENT },
      { user_id: 5, created_at: OTHER },
    ])

    await expect(agentAnalyticsRepository.entryMoments(3, FROM, TO)).resolves.toEqual([
      { userId: 4, at: MOMENT },
      { userId: 5, at: OTHER },
    ])
  })

  it("reads the id of the user and the moment, and no other column: no name, no e-mail", async () => {
    await agentAnalyticsRepository.entryMoments(3, FROM, TO)

    const select = (mockEntryFindMany.mock.calls[0]?.[0] as { select: object }).select
    expect(Object.keys(select).sort()).toEqual(["created_at", "user_id"])
  })

  it("passes an error on", async () => {
    mockEntryFindMany.mockRejectedValue(new Error("boom"))

    await expect(agentAnalyticsRepository.entryMoments(3, FROM, TO)).rejects.toThrow("boom")
  })
})
