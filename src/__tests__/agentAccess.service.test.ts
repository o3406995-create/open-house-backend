import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import { AGENT_ERROR_NO_PROFILE } from "../constants/agentProperty.js"

// The repository is replaced with a fake, so these tests never touch the database. The service is loaded
// AFTER the fake is registered (see savedProperty.service.test.ts for why).
const mockFindAgentId = jest.fn<(userId: number) => Promise<number | null>>()

let agentAccessService: typeof import("../services/agentAccess.service.js").agentAccessService

beforeAll(async () => {
  jest.doMock("../repositories/agentProperty.repository.js", () => ({
    agentPropertyRepository: { findAgentId: (userId: number) => mockFindAgentId(userId) },
  }))

  const loaded = await import("../services/agentAccess.service.js")
  agentAccessService = loaded.agentAccessService
})

beforeEach(() => {
  mockFindAgentId.mockReset()
  mockFindAgentId.mockResolvedValue(5)
})

describe("agentAccessService.requireAgentId", () => {
  it("answers the id of the profile of the user", async () => {
    await expect(agentAccessService.requireAgentId(7)).resolves.toBe(5)
  })

  it("looks the profile up by the id of the user", async () => {
    await agentAccessService.requireAgentId(7)

    expect(mockFindAgentId).toHaveBeenCalledWith(7)
  })

  it("answers 409 for an account with no profile", async () => {
    mockFindAgentId.mockResolvedValue(null)

    await expect(agentAccessService.requireAgentId(7)).rejects.toMatchObject({
      statusCode: 409,
      message: AGENT_ERROR_NO_PROFILE,
    })
  })

  it("passes an error of the look-up on", async () => {
    mockFindAgentId.mockRejectedValue(new Error("database is down"))

    await expect(agentAccessService.requireAgentId(7)).rejects.toThrow("database is down")
  })
})
