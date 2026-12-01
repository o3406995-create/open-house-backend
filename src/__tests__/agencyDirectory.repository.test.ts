import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"

// Prisma is replaced with a fake, so these tests check what is asked of the database and what is done with the
// answer. The repository is loaded AFTER the fake is registered (see savedProperty.service.test.ts for why).
type Call = (args: unknown) => Promise<unknown>

const mockFindMany = jest.fn<Call>()

let agencyDirectoryRepository: typeof import("../repositories/agencyDirectory.repository.js").agencyDirectoryRepository

beforeAll(async () => {
  jest.doMock("../lib/prisma.js", () => ({
    prisma: { agency: { findMany: (args: unknown) => mockFindMany(args) } },
  }))

  const loaded = await import("../repositories/agencyDirectory.repository.js")
  agencyDirectoryRepository = loaded.agencyDirectoryRepository
})

beforeEach(() => {
  mockFindMany.mockReset()
  mockFindMany.mockResolvedValue([])
})

// An agent that can be listed: an agent account that is published, active and not deleted. Written out here, and not
// taken from the constants, so that a wrong constant is caught.
const LISTED_AGENT = { published: true, user: { role: "AGENT", status: "ACTIVE", is_deleted: false } }

const asked = async () => {
  await agencyDirectoryRepository.listWithAgents()
  return mockFindMany.mock.calls[0]?.[0] as {
    where: unknown
    select: Record<string, unknown>
  }
}

describe("agencyDirectoryRepository.listWithAgents", () => {
  it("asks for the agencies that have at least one agent that is an active agent account, not deleted", async () => {
    expect((await asked()).where).toEqual({ agents: { some: LISTED_AGENT } })
  })

  it("counts only the agents of that kind", async () => {
    expect((await asked()).select._count).toEqual({ select: { agents: { where: LISTED_AGENT } } })
  })

  it("reads these columns of an agency, and nothing of an agent", async () => {
    expect(Object.keys((await asked()).select).sort()).toEqual([
      "_count",
      "address",
      "agency_id",
      "email",
      "name",
      "phone",
      "postcode",
      "state",
      "suburb",
      "website",
    ])
  })

  it("answers what the database answers", async () => {
    const rows = [{ agency_id: 1, name: "Riverside Realty" }]
    mockFindMany.mockResolvedValue(rows)

    await expect(agencyDirectoryRepository.listWithAgents()).resolves.toEqual(rows)
  })

  it("passes an error on", async () => {
    mockFindMany.mockRejectedValue(new Error("boom"))

    await expect(agencyDirectoryRepository.listWithAgents()).rejects.toThrow("boom")
  })
})
