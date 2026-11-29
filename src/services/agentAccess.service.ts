import { agentPropertyRepository } from "../repositories/agentProperty.repository.js"
import { AppError } from "../lib/AppError.js"
import { AGENT_ERROR_NO_PROFILE } from "../constants/agentProperty.js"

export const agentAccessService = {
  // What an agent tracks hangs on the agent profile, so an account with none has nothing to work with.
  // Answers the id of the profile; the account that has none gets a 409.
  requireAgentId: async (userId: number): Promise<number> => {
    const agentId = await agentPropertyRepository.findAgentId(userId)

    if (agentId === null) {
      throw new AppError(AGENT_ERROR_NO_PROFILE, 409)
    }

    return agentId
  },
}
