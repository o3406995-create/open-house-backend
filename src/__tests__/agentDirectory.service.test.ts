import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { ListAgentsInput } from "../validators/agentDirectory.validator.js"

// The repository is replaced with a fake, so these tests never touch the database. The helpers that find the
// area, sort and make the fields are the real ones: what leaves the service is what is checked. The service is
// loaded AFTER the fake is registered (see savedProperty.service.test.ts for why).
const mockListListed = jest.fn<(agencyId?: number) => Promise<unknown[]>>()

let agentDirectoryService: typeof import("../services/agentDirectory.service.js").agentDirectoryService

beforeAll(async () => {
  jest.doMock("../repositories/agentDirectory.repository.js", () => ({
    agentDirectoryRepository: { listListed: (agencyId?: number) => mockListListed(agencyId) },
  }))

  const loaded = await import("../services/agentDirectory.service.js")
  agentDirectoryService = loaded.agentDirectoryService
})

const row = (id: number, name: string, agencyId: number, suburb: string | null, postcode: string | null) => ({
  agent_id: id,
  bio: null,
  profile_image: null,
  website: null,
  user: { name },
  agency: { agency_id: agencyId, name: `Agency ${agencyId}`, suburb, state: "QLD", postcode },
})

const ROWS = [
  row(1, "Charlie Agent", 10, "West End", "4101"),
  row(2, "alpha agent", 10, "WEST END", "4101"),
  row(3, "Bravo Agent", 11, "Toowong", "4066"),
  row(4, "Delta Agent", 12, "Westlake", "4074"),
  row(5, "Echo Agent", 13, null, null),
]

beforeEach(() => {
  mockListListed.mockReset()
  mockListListed.mockResolvedValue(ROWS)
})

const postcode = (value: string): ListAgentsInput["area"] => ({ kind: "postcode", postcode: value })
const suburb = (prefix: string): ListAgentsInput["area"] => ({ kind: "suburb", prefix })
const list = (area: ListAgentsInput["area"], page = 1, pageSize = 20, agencyId?: number) =>
  agentDirectoryService.list({ area, agencyId, page, pageSize })
const ids = (result: Awaited<ReturnType<typeof list>>) => result.agents.map((agent) => agent.agentId)

describe("agentDirectoryService.list: the area and the agency", () => {
  it("reads the agents that can be listed, once", async () => {
    await list(postcode("4101"))

    expect(mockListListed).toHaveBeenCalledTimes(1)
  })

  it("asks for the agents of every agency when none is given", async () => {
    await list(postcode("4101"))

    expect(mockListListed).toHaveBeenCalledWith(undefined)
  })

  it("asks for the agents of the agency when one is given", async () => {
    await list(postcode("4101"), 1, 20, 10)

    expect(mockListListed).toHaveBeenCalledWith(10)
  })

  it("answers the agents who work in a postcode, and no others", async () => {
    expect(ids(await list(postcode("4101")))).toEqual([2, 1])
  })

  it("answers the agents whose agency is in a suburb that begins with the text, whatever the capitals", async () => {
    expect(ids(await list(suburb("west")))).toEqual([2, 1, 4])
  })

  it("does not answer an agent whose suburb only has the text inside", async () => {
    expect(ids(await list(suburb("end")))).toEqual([])
  })

  it("does not answer an agent whose agency has no suburb or no postcode", async () => {
    expect(ids(await list(suburb("echo")))).toEqual([])
    expect(ids(await list(postcode("0000")))).toEqual([])
  })

  it("answers an empty list and a total of 0 when no agent works in the area", async () => {
    const result = await list(postcode("9999"))

    expect(result.agents).toEqual([])
    expect(result.total).toBe(0)
  })
})

describe("agentDirectoryService.list: the order and the pages", () => {
  it("sorts them by the name of the agent, whatever the capitals", async () => {
    expect((await list(suburb("west"))).agents.map((agent) => agent.name)).toEqual([
      "alpha agent",
      "Charlie Agent",
      "Delta Agent",
    ])
  })

  it("puts the profile that was made first before the other when the names are the same", async () => {
    mockListListed.mockResolvedValue([
      row(9, "Same Person", 10, "West End", "4101"),
      row(4, "same person", 10, "West End", "4101"),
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

    expect(result.agents).toEqual([])
    expect(result.total).toBe(3)
  })

  it("says which page and page size it answered", async () => {
    const result = await list(suburb("west"), 2, 2)

    expect([result.page, result.pageSize]).toEqual([2, 2])
  })
})

describe("agentDirectoryService.list: what is answered", () => {
  it("answers the fields of the answer and the agency as an object, not the columns of the database", async () => {
    const item = (await list(postcode("4101"))).agents[0]

    expect(item).toMatchObject({ agentId: 2, name: "alpha agent", agency: { agencyId: 10, name: "Agency 10" } })
    expect(Object.keys(item ?? {})).not.toContain("agent_id")
    expect(Object.keys(item ?? {})).not.toContain("user")
  })

  it("passes an error of the repository on", async () => {
    mockListListed.mockRejectedValue(new Error("database is down"))

    await expect(list(postcode("4101"))).rejects.toThrow("database is down")
  })
})
