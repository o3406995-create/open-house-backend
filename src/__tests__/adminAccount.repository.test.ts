import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"

// Prisma is replaced with a fake, so these tests check what is asked of the database. The repository is loaded AFTER the
// fake is registered (see savedProperty.service.test.ts for why).
const mockUserFindMany = jest.fn<(args: unknown) => Promise<unknown>>()
const mockProfileFindMany = jest.fn<(args: unknown) => Promise<unknown>>()

let adminAccountRepository: typeof import("../repositories/adminAccount.repository.js").adminAccountRepository

beforeAll(async () => {
  jest.doMock("../lib/prisma.js", () => ({
    prisma: {
      user: { findMany: (args: unknown) => mockUserFindMany(args) },
      agentProfile: { findMany: (args: unknown) => mockProfileFindMany(args) },
    },
  }))

  const loaded = await import("../repositories/adminAccount.repository.js")
  adminAccountRepository = loaded.adminAccountRepository
})

beforeEach(() => {
  mockUserFindMany.mockReset()
  mockProfileFindMany.mockReset()
  mockUserFindMany.mockResolvedValue([])
  mockProfileFindMany.mockResolvedValue([])
})

const userArgs = () =>
  mockUserFindMany.mock.calls[0]?.[0] as { where: Record<string, unknown>; select: Record<string, unknown>; orderBy: unknown }

describe("adminAccountRepository.findCandidates", () => {
  it("asks for the accounts that are not deleted, and only for a USER or an AGENT, when nothing is filtered", async () => {
    await adminAccountRepository.findCandidates({})

    expect(userArgs().where).toEqual({ is_deleted: false, role: { in: ["USER", "AGENT"] } })
  })

  it("never has an admin in the list that it asks for", async () => {
    await adminAccountRepository.findCandidates({})

    expect(JSON.stringify(userArgs().where)).not.toContain("ADMIN")
  })

  it("asks for exactly one role when one is given", async () => {
    await adminAccountRepository.findCandidates({ role: "AGENT" })

    expect(userArgs().where).toEqual({ is_deleted: false, role: "AGENT" })
  })

  it("asks for a status when one is given, and has no status in the question when it is not", async () => {
    await adminAccountRepository.findCandidates({ status: "DISABLED" })
    expect(userArgs().where).toEqual({ is_deleted: false, role: { in: ["USER", "AGENT"] }, status: "DISABLED" })

    mockUserFindMany.mockClear()
    await adminAccountRepository.findCandidates({})
    expect(Object.keys(userArgs().where)).not.toContain("status")
  })

  it("asks for a role and a status together", async () => {
    await adminAccountRepository.findCandidates({ role: "USER", status: "ACTIVE" })

    expect(userArgs().where).toEqual({ is_deleted: false, role: "USER", status: "ACTIVE" })
  })

  it("reads these columns of the account and nothing else: no password", async () => {
    await adminAccountRepository.findCandidates({})

    expect(userArgs().select).toEqual({
      user_id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      status: true,
      created_at: true,
    })
    expect(Object.keys(userArgs().select)).not.toContain("password_hash")
  })

  it("sorts the newest first, by the moment of registration and then by the id", async () => {
    await adminAccountRepository.findCandidates({})

    expect(userArgs().orderBy).toEqual([{ created_at: "desc" }, { user_id: "desc" }])
  })

  it("asks for the whole list: the page is cut in the service, after the search", async () => {
    await adminAccountRepository.findCandidates({})

    const args = mockUserFindMany.mock.calls[0]?.[0] as Record<string, unknown>

    expect(Object.keys(args).sort()).toEqual(["orderBy", "select", "where"])
  })

  it("answers what the database answers", async () => {
    const rows = [{ user_id: 7 }]
    mockUserFindMany.mockResolvedValue(rows)

    await expect(adminAccountRepository.findCandidates({})).resolves.toEqual(rows)
  })

  it("passes an error of the database on", async () => {
    mockUserFindMany.mockRejectedValue(new Error("database is down"))

    await expect(adminAccountRepository.findCandidates({})).rejects.toThrow("database is down")
  })
})

describe("adminAccountRepository.findAgentInfo", () => {
  it("asks nothing, and answers an empty list, when there is no account", async () => {
    await expect(adminAccountRepository.findAgentInfo([])).resolves.toEqual([])
    expect(mockProfileFindMany).not.toHaveBeenCalled()
  })

  it("asks for the profiles of these accounts, and reads the id of the profile and the id and the name of the agency", async () => {
    await adminAccountRepository.findAgentInfo([3, 8])

    expect(mockProfileFindMany).toHaveBeenCalledTimes(1)
    expect(mockProfileFindMany.mock.calls[0]?.[0]).toEqual({
      where: { user_id: { in: [3, 8] } },
      select: { user_id: true, agent_id: true, agency: { select: { agency_id: true, name: true } } },
    })
  })

  it("answers what the database answers", async () => {
    const rows = [{ user_id: 3, agent_id: 5 }]
    mockProfileFindMany.mockResolvedValue(rows)

    await expect(adminAccountRepository.findAgentInfo([3])).resolves.toEqual(rows)
  })
})
