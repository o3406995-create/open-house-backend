import { agentProfileRepository } from "../repositories/agentProfile.repository.js"
import { AppError } from "../lib/AppError.js"
import { toAgentProfile } from "../mappers/agentProfileMapper.js"
import { AGENT_ERROR_NOT_FOUND } from "../constants/agentDirectory.js"

export const agentProfileService = {
  // The public profile of one agent. A profile that does not exist, an account that is disabled or deleted and an
  // account that is not an agent all answer the same 404, so that nothing can be learned about an account by
  // asking for its id.
  get: async (agentId: number) => {
    const row = await agentProfileRepository.findListedById(agentId)

    if (!row) {
      throw new AppError(AGENT_ERROR_NOT_FOUND, 404)
    }

    return { agent: toAgentProfile(row) }
  },
}
