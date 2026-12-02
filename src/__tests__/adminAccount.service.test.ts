import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"

// The repository is replaced with a fake, so these tests never touch the database. The search, the page and the mapper are
// the real ones: what leaves the service is what is checked. The service is loaded AFTER the fake is registered (see
// savedProperty.service.test.ts for why).
const mockFindCandidates = jest.fn<(filter: unknown) => Promise<unknown[]>>()
const mockFindAgentInfo = jest.fn<(userIds: number[]) => Promise<unknown[]>>()

let adminAccountService: typeof import("../services/adminAccount.service.js").adminAccountService

beforeAll(async () => {
  jest.doMock("../repositories/adminAccount.repository.js", () => ({
    adminAccountRepository: {
      findCandidates: (filter: unknown) => mockFindCandidates(filter),
      findAgentInfo: (userIds: number[]) => mockFindAgentInfo(userIds),
    },
  }))

  const loaded = await import("../services/adminAccount.service.js")
  adminAccountService = loaded.adminAccountService
})

const account = (id: number, name: string, email: string, role = "USER") => ({
  user_id: id,
  name,
  email,
  phone: null,
  role,
  status: "ACTIVE",
  created_at: new Date("2026-01-02T03:04:05.000Z"),
})

const ALEX = account(1, "Alex Agent", "alex@example.com", "AGENT")
const BLAIR = account(2, "Blair Buyer", "blair@example.com")
const CASEY = account(3, "Casey Alexander", "casey@example.org")
const DANA = account(4, "Dana Agent", "dana@example.com", "AGENT")
const ELLIS = account(5, "Ellis Buyer", "ellis@example.com")
const ALL = [ALEX, BLAIR, CASEY, DANA, ELLIS]

const INFO = { user_id: 1, agent_id: 5, agency: { agency_id: 3, name: "Riverside Realty" } }

beforeEach(() => {
  mockFindCandidates.mockReset()
  mockFindAgentInfo.mockReset()
  mockFindCandidates.mockResolvedValue(ALL)
  mockFindAgentInfo.mockResolvedValue([])
})

const list = (input: { q?: string; role?: "USER" | "AGENT"; status?: "ACTIVE" | "DISABLED"; page?: number; pageSize?: number } = {}) =>
  adminAccountService.list({ page: 1, pageSize: 20, ...input })

const ids = (result: Awaited<ReturnType<typeof list>>) => result.accounts.map((item) => item.userId)

describe("adminAccountService.list: what it asks the database", () => {
  it("asks for the role and the status that were given, and not for the search", async () => {
    await list({ q: "alex", role: "AGENT", status: "DISABLED" })

    expect(mockFindCandidates).toHaveBeenCalledTimes(1)
    expect(mockFindCandidates).toHaveBeenCalledWith({ role: "AGENT", status: "DISABLED" })
  })

  it("asks for no filter when none was given", async () => {
    await list()

    expect(mockFindCandidates).toHaveBeenCalledWith({ role: undefined, status: undefined })
  })
})

describe("adminAccountService.list: the search and the page", () => {
  it("answers every account, in the order that it came, when there is no search", async () => {
    const result = await list()

    expect(ids(result)).toEqual([1, 2, 3, 4, 5])
    expect(result.total).toBe(5)
  })

  it("finds a part of the name, whatever the capitals, and counts only what was found", async () => {
    const result = await list({ q: "ALEX" })

    expect(ids(result)).toEqual([1, 3])
    expect(result.total).toBe(2)
  })

  it("finds a part of the e-mail", async () => {
    const result = await list({ q: "@example.org" })

    expect(ids(result)).toEqual([3])
  })

  it("answers nothing, and a total of 0, when nothing is found", async () => {
    const result = await list({ q: "zzz" })

    expect(result.accounts).toEqual([])
    expect(result.total).toBe(0)
  })

  it("cuts the page from what was found, and the total is the whole number, not the number on the page", async () => {
    const result = await list({ page: 1, pageSize: 2 })

    expect(ids(result)).toEqual([1, 2])
    expect(result.total).toBe(5)
  })

  it("answers the last page short, and a page after the end empty, with the same total", async () => {
    const last = await list({ page: 3, pageSize: 2 })
    const after = await list({ page: 4, pageSize: 2 })

    expect(ids(last)).toEqual([5])
    expect(after.accounts).toEqual([])
    expect(after.total).toBe(5)
  })

  it("searches first and cuts the page after: the second page of a search is the second page of what was found", async () => {
    const result = await list({ q: "agent", page: 2, pageSize: 1 })

    expect(ids(result)).toEqual([4])
    expect(result.total).toBe(2)
  })

  it("answers the page and the page size that were asked for", async () => {
    const result = await list({ page: 2, pageSize: 3 })

    expect(result.page).toBe(2)
    expect(result.pageSize).toBe(3)
    expect(Object.keys(result).sort()).toEqual(["accounts", "page", "pageSize", "total"])
  })
})

describe("adminAccountService.list: the agents", () => {
  it("asks for the profiles of the agents on the page, and of nobody else", async () => {
    await list({ page: 1, pageSize: 2 })

    expect(mockFindAgentInfo).toHaveBeenCalledTimes(1)
    expect(mockFindAgentInfo).toHaveBeenCalledWith([1])
  })

  it("does not ask for the profile of an agent that is not on the page", async () => {
    await list({ page: 1, pageSize: 3 })

    expect(mockFindAgentInfo).toHaveBeenCalledWith([1])
    expect(mockFindAgentInfo).not.toHaveBeenCalledWith(expect.arrayContaining([4]))
  })

  it("asks with an empty list when there is no agent on the page", async () => {
    mockFindCandidates.mockResolvedValue([BLAIR, ELLIS])

    await list()

    expect(mockFindAgentInfo).toHaveBeenCalledWith([])
  })

  it("gives an agent its profile and its agency, and a user nothing", async () => {
    mockFindAgentInfo.mockResolvedValue([INFO])

    const result = await list({ page: 1, pageSize: 2 })

    expect(result.accounts[0]).toMatchObject({ userId: 1, agentId: 5, agency: { agencyId: 3, name: "Riverside Realty" } })
    expect(result.accounts[1]).toMatchObject({ userId: 2, agentId: null, agency: null })
  })

  it("answers null for an agent account that has no profile yet, and does not fail", async () => {
    mockFindAgentInfo.mockResolvedValue([])

    const result = await list({ page: 1, pageSize: 1 })

    expect(result.accounts[0]).toMatchObject({ userId: 1, role: "AGENT", agentId: null, agency: null })
  })

  it("never lets the password out", async () => {
    mockFindCandidates.mockResolvedValue([{ ...ALEX, password_hash: "secret-hash" }])

    const result = await list()

    expect(JSON.stringify(result)).not.toContain("secret-hash")
  })
})

describe("adminAccountService.list: errors", () => {
  it("passes an error of the list on, and asks nothing more", async () => {
    mockFindCandidates.mockRejectedValue(new Error("database is down"))

    await expect(list()).rejects.toThrow("database is down")
    expect(mockFindAgentInfo).not.toHaveBeenCalled()
  })

  it("passes an error of the profiles on", async () => {
    mockFindAgentInfo.mockRejectedValue(new Error("profiles are down"))

    await expect(list()).rejects.toThrow("profiles are down")
  })
})
