import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import { AGENT_ERROR_NOT_FOUND } from "../constants/agentDirectory.js"

// The repository is replaced with a fake, so these tests never touch the database. The mapper is the real one: what
// leaves the service is what is checked. The service is loaded AFTER the fake is registered (see
// savedProperty.service.test.ts for why).
const mockFindListedById = jest.fn<(agentId: number) => Promise<unknown>>()

let agentProfileService: typeof import("../services/agentProfile.service.js").agentProfileService

beforeAll(async () => {
  jest.doMock("../repositories/agentProfile.repository.js", () => ({
    agentProfileRepository: { findListedById: (agentId: number) => mockFindListedById(agentId) },
  }))

  const loaded = await import("../services/agentProfile.service.js")
  agentProfileService = loaded.agentProfileService
})

const ROW = {
  agent_id: 7,
  bio: null,
  profile_image: null,
  website: null,
  license_number: "LIC-12345",
  contact_email: null,
  serviceAreas: [],
  user: { name: "Alex Agent", phone: null },
  agency: {
    agency_id: 3,
    name: "Riverside Realty",
    address: null,
    suburb: "West End",
    state: "QLD",
    postcode: "4101",
    phone: null,
    email: null,
    website: null,
  },
}

beforeEach(() => {
  mockFindListedById.mockReset()
  mockFindListedById.mockResolvedValue(ROW)
})

describe("agentProfileService.get", () => {
  it("asks for the agent with this id", async () => {
    await agentProfileService.get(7)

    expect(mockFindListedById).toHaveBeenCalledTimes(1)
    expect(mockFindListedById).toHaveBeenCalledWith(7)
  })

  it("answers the profile under agent, with the fields of the answer and not the columns of the database", async () => {
    const result = await agentProfileService.get(7)

    expect(result).toMatchObject({
      agent: { agentId: 7, name: "Alex Agent", licenseNumber: "LIC-12345", agency: { agencyId: 3, name: "Riverside Realty" } },
    })
    expect(Object.keys(result)).toEqual(["agent"])
    expect(Object.keys(result.agent)).not.toContain("agent_id")
    expect(Object.keys(result.agent)).not.toContain("user")
  })

  it("answers 404 with the message when there is no such agent (the repository answers null for one that is disabled, deleted or not an agent too)", async () => {
    mockFindListedById.mockResolvedValue(null)

    await expect(agentProfileService.get(7)).rejects.toMatchObject({
      statusCode: 404,
      message: AGENT_ERROR_NOT_FOUND,
    })
  })

  it("passes an error of the repository on", async () => {
    mockFindListedById.mockRejectedValue(new Error("database is down"))

    await expect(agentProfileService.get(7)).rejects.toThrow("database is down")
  })
})
