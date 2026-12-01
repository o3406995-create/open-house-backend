import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"

// Prisma is replaced with a fake, so these tests check what is asked of the database and what is done with the
// answer. The repository is loaded AFTER the fake is registered (see savedProperty.service.test.ts for why).
type Call = (args: unknown) => Promise<unknown>

const mockFindMany = jest.fn<Call>()

let agentDirectoryRepository: typeof import("../repositories/agentDirectory.repository.js").agentDirectoryRepository

beforeAll(async () => {
  jest.doMock("../lib/prisma.js", () => ({
    prisma: { agentProfile: { findMany: (args: unknown) => mockFindMany(args) } },
  }))

  const loaded = await import("../repositories/agentDirectory.repository.js")
  agentDirectoryRepository = loaded.agentDirectoryRepository
})

beforeEach(() => {
  mockFindMany.mockReset()
  mockFindMany.mockResolvedValue([])
})

// An agent that can be listed: an agent account that is published, active and not deleted. Written out here, and not taken
// from the constants, so that a wrong constant is caught.
const LISTED_USER = { published: true, user: { role: "AGENT", status: "ACTIVE", is_deleted: false } }

const asked = async (agencyId?: number) => {
  await agentDirectoryRepository.listListed(agencyId)
  return mockFindMany.mock.calls[0]?.[0] as { where: unknown; select: Record<string, unknown> }
}

describe("agentDirectoryRepository.listListed", () => {
  it("asks for the agents that have an active agent account that is not deleted", async () => {
    expect((await asked()).where).toEqual(LISTED_USER)
  })

  it("asks only for the agents of the agency when one is given, and still only for those", async () => {
    expect((await asked(7)).where).toEqual({ ...LISTED_USER, agency_id: 7 })
  })

  it("reads these columns of a profile, and not the license number", async () => {
    expect(Object.keys((await asked()).select).sort()).toEqual([
      "agency",
      "agent_id",
      "bio",
      "profile_image",
      "user",
      "website",
    ])
  })

  it("reads the name of the account and nothing else of it: no e-mail, no phone, no password", async () => {
    expect((await asked()).select.user).toEqual({ select: { name: true } })
  })

  it("reads these columns of the agency", async () => {
    expect((await asked()).select.agency).toEqual({
      select: { agency_id: true, name: true, suburb: true, state: true, postcode: true },
    })
  })

  it("answers what the database answers", async () => {
    const rows = [{ agent_id: 1 }]
    mockFindMany.mockResolvedValue(rows)

    await expect(agentDirectoryRepository.listListed()).resolves.toEqual(rows)
  })

  it("passes an error on", async () => {
    mockFindMany.mockRejectedValue(new Error("boom"))

    await expect(agentDirectoryRepository.listListed()).rejects.toThrow("boom")
  })
})
