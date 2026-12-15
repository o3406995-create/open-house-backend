import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"

// Prisma is replaced with a fake, so these tests check what is asked of the database and what is done with the
// answer. The repository is loaded AFTER the fake is registered (see savedProperty.service.test.ts for why).
type Call = (args: unknown) => Promise<unknown>

const mockFindFirst = jest.fn<Call>()

let agentProfileRepository: typeof import("../repositories/agentProfile.repository.js").agentProfileRepository

beforeAll(async () => {
  jest.doMock("../lib/prisma.js", () => ({
    prisma: { agentProfile: { findFirst: (args: unknown) => mockFindFirst(args) } },
  }))

  const loaded = await import("../repositories/agentProfile.repository.js")
  agentProfileRepository = loaded.agentProfileRepository
})

beforeEach(() => {
  mockFindFirst.mockReset()
  mockFindFirst.mockResolvedValue(null)
})

// An agent that can be listed: an agent account that is published, active and not deleted. Written out here, and not taken
// from the constants, so that a wrong constant is caught.
const LISTED_USER = { published: true, user: { role: "AGENT", status: "ACTIVE", is_deleted: false } }

const asked = async (agentId = 7) => {
  await agentProfileRepository.findListedById(agentId)
  return mockFindFirst.mock.calls[0]?.[0] as { where: unknown; select: Record<string, unknown> }
}

describe("agentProfileRepository.findListedById", () => {
  it("asks for the profile with this id, and only when its account is an active agent account that is not deleted", async () => {
    expect((await asked(7)).where).toEqual({ agent_id: 7, ...LISTED_USER })
  })

  it("reads these columns of a profile, and the license number with them", async () => {
    expect(Object.keys((await asked()).select).sort()).toEqual([
      "agency",
      "agent_id",
      "bio",
      "contact_email",
      "license_number",
      "profile_image",
      "serviceAreas",
      "user",
      "website",
    ])
  })

  it("reads the name and the phone of the account and nothing else of it: no e-mail, no password, no status, no role", async () => {
    expect((await asked()).select.user).toEqual({ select: { name: true, phone: true } })
  })

  it("reads these columns of the agency", async () => {
    expect((await asked()).select.agency).toEqual({
      select: {
        agency_id: true,
        name: true,
        address: true,
        suburb: true,
        state: true,
        postcode: true,
        phone: true,
        email: true,
        website: true,
      },
    })
  })

  it("reads the service areas in the order that they were added, and nothing but the text", async () => {
    expect((await asked()).select.serviceAreas).toEqual({ select: { area: true }, orderBy: { area_id: "asc" } })
  })

  it("answers what the database answers", async () => {
    const row = { agent_id: 7 }
    mockFindFirst.mockResolvedValue(row)

    await expect(agentProfileRepository.findListedById(7)).resolves.toEqual(row)
  })

  it("answers null when there is none", async () => {
    await expect(agentProfileRepository.findListedById(7)).resolves.toBeNull()
  })

  it("passes an error on", async () => {
    mockFindFirst.mockRejectedValue(new Error("boom"))

    await expect(agentProfileRepository.findListedById(7)).rejects.toThrow("boom")
  })
})

describe("agentProfileRepository.findListedIdByContactEmail", () => {
  it("asks for a listed agent whose public contact e-mail is one of these, the lowest id first, and reads only the id", async () => {
    await agentProfileRepository.findListedIdByContactEmail(["A@x.com", "a@x.com"])

    expect(mockFindFirst).toHaveBeenCalledWith({
      where: { contact_email: { in: ["A@x.com", "a@x.com"] }, ...LISTED_USER },
      select: { agent_id: true },
      orderBy: { agent_id: "asc" },
    })
  })

  it("never looks at the e-mail of the account, which is the login", async () => {
    await agentProfileRepository.findListedIdByContactEmail(["a@x.com"])

    expect(JSON.stringify(mockFindFirst.mock.calls[0]?.[0])).not.toContain('"user":{"email"')
  })

  it("gives back what the database answered", async () => {
    mockFindFirst.mockResolvedValue({ agent_id: 4 })

    expect(await agentProfileRepository.findListedIdByContactEmail(["a@x.com"])).toEqual({ agent_id: 4 })
  })
})
