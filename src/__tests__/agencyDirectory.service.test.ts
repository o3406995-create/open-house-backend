import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { ListAgenciesInput } from "../validators/agency.validator.js"

// The repository is replaced with a fake, so these tests never touch the database. The helpers that find the
// area, sort and make the fields are the real ones: what leaves the service is what is checked. The service is
// loaded AFTER the fake is registered (see savedProperty.service.test.ts for why).
const mockListWithAgents = jest.fn<() => Promise<unknown[]>>()

let agencyDirectoryService: typeof import("../services/agencyDirectory.service.js").agencyDirectoryService

beforeAll(async () => {
  jest.doMock("../repositories/agencyDirectory.repository.js", () => ({
    agencyDirectoryRepository: { listWithAgents: () => mockListWithAgents() },
  }))

  const loaded = await import("../services/agencyDirectory.service.js")
  agencyDirectoryService = loaded.agencyDirectoryService
})

const row = (id: number, name: string, suburb: string | null, postcode: string | null, agents = 1) => ({
  agency_id: id,
  name,
  address: null,
  suburb,
  state: "QLD",
  postcode,
  phone: null,
  email: null,
  website: null,
  _count: { agents },
})

const ROWS = [
  row(1, "Charlie Realty", "West End", "4101"),
  row(2, "alpha Realty", "WEST END", "4101", 2),
  row(3, "Bravo Realty", "Toowong", "4066"),
  row(4, "Delta Realty", "Westlake", "4074"),
  row(5, "Echo Realty", null, null),
]

beforeEach(() => {
  mockListWithAgents.mockReset()
  mockListWithAgents.mockResolvedValue(ROWS)
})

const postcode = (value: string): ListAgenciesInput["area"] => ({ kind: "postcode", postcode: value })
const suburb = (prefix: string): ListAgenciesInput["area"] => ({ kind: "suburb", prefix })
const list = (area: ListAgenciesInput["area"], page = 1, pageSize = 20) =>
  agencyDirectoryService.list({ area, page, pageSize })
const ids = (result: Awaited<ReturnType<typeof list>>) => result.agencies.map((agency) => agency.agencyId)

describe("agencyDirectoryService.list: the area", () => {
  it("reads the agencies that have an agent, once", async () => {
    await list(postcode("4101"))

    expect(mockListWithAgents).toHaveBeenCalledTimes(1)
  })

  it("answers the agencies of a postcode, and no others", async () => {
    expect(ids(await list(postcode("4101")))).toEqual([2, 1])
  })

  it("answers the agencies whose suburb begins with the text, whatever the capitals", async () => {
    expect(ids(await list(suburb("west")))).toEqual([2, 1, 4])
  })

  it("does not answer an agency whose suburb only has the text inside", async () => {
    expect(ids(await list(suburb("end")))).toEqual([])
  })

  it("does not answer an agency that has no suburb for a suburb, nor one that has no postcode for a postcode", async () => {
    expect(ids(await list(suburb("echo")))).toEqual([])
    expect(ids(await list(postcode("0000")))).toEqual([])
  })

  it("answers an empty list and a total of 0 when no agency is in the area", async () => {
    const result = await list(postcode("9999"))

    expect(result.agencies).toEqual([])
    expect(result.total).toBe(0)
  })
})

describe("agencyDirectoryService.list: the order and the pages", () => {
  it("sorts them by name, whatever the capitals", async () => {
    expect((await list(suburb("west"))).agencies.map((agency) => agency.name)).toEqual([
      "alpha Realty",
      "Charlie Realty",
      "Delta Realty",
    ])
  })

  it("puts the one that was made first before the other when the names are the same", async () => {
    mockListWithAgents.mockResolvedValue([
      row(9, "Same Realty", "West End", "4101"),
      row(4, "same realty", "West End", "4101"),
    ])

    expect(ids(await list(postcode("4101")))).toEqual([4, 9])
  })

  it("answers one page of them, and the number of all of them as the total", async () => {
    const result = await list(suburb("west"), 1, 2)

    expect(ids(result)).toEqual([2, 1])
    expect(result.total).toBe(3)
  })

  it("answers the next page", async () => {
    expect(ids(await list(suburb("west"), 2, 2))).toEqual([4])
  })

  it("answers an empty page, with the total, for a page after the last", async () => {
    const result = await list(suburb("west"), 3, 2)

    expect(result.agencies).toEqual([])
    expect(result.total).toBe(3)
  })

  it("says which page and page size it answered", async () => {
    const result = await list(suburb("west"), 2, 2)

    expect([result.page, result.pageSize]).toEqual([2, 2])
  })
})

describe("agencyDirectoryService.list: what is answered", () => {
  it("answers the fields of the answer and the number of agents, not the columns of the database", async () => {
    const item = (await list(postcode("4101"))).agencies[0]

    expect(item).toMatchObject({ agencyId: 2, name: "alpha Realty", agentCount: 2 })
    expect(Object.keys(item ?? {})).not.toContain("agency_id")
    expect(Object.keys(item ?? {})).not.toContain("_count")
  })

  it("passes an error of the repository on", async () => {
    mockListWithAgents.mockRejectedValue(new Error("database is down"))

    await expect(list(postcode("4101"))).rejects.toThrow("database is down")
  })
})
