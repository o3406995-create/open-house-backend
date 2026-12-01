import { agentProfileEditRepository, type AgencyChange } from "../repositories/agentProfileEdit.repository.js"
import { AppError } from "../lib/AppError.js"
import { isTransactionConflictError, isUniqueConstraintError } from "../helper/prismaErrors.js"
import { toOwnAgentProfile } from "../mappers/ownAgentProfileMapper.js"
import { AGENT_ERROR_NO_PROFILE } from "../constants/agentProperty.js"
import { ADMIN_ERROR_AGENCY_NOT_FOUND } from "../constants/admin.js"
import { AGENT_PROFILE_ERROR_CONFLICT } from "../constants/agentProfile.js"
import type { UpdateAgentProfileInput } from "../validators/agentProfile.validator.js"

function toAgencyChange(input: UpdateAgentProfileInput): AgencyChange {
  if (input.agencyId !== undefined) return { kind: "existing", agencyId: input.agencyId }
  if (input.agency !== undefined) return { kind: "new", agency: input.agency }

  return { kind: "keep" }
}

export const agentProfileEditService = {
  // The profile of the agent that is logged in. An account that has no profile yet gets a 409.
  get: async (userId: number) => {
    const row = await agentProfileEditRepository.findByUserId(userId)

    if (!row) {
      throw new AppError(AGENT_ERROR_NO_PROFILE, 409)
    }

    return { profile: toOwnAgentProfile(row) }
  },

  // Replaces what the agent may change, in one transaction, and answers the profile as it is afterwards
  update: async (userId: number, input: UpdateAgentProfileInput) => {
    let result: Awaited<ReturnType<typeof agentProfileEditRepository.update>>

    try {
      result = await agentProfileEditRepository.update(userId, {
        name: input.name,
        phone: input.phone,
        contact_email: input.contactEmail,
        bio: input.bio,
        profile_image: input.profileImage,
        website: input.website,
        published: input.published,
        serviceAreas: input.serviceAreas,
        agency: toAgencyChange(input),
      })
    } catch (err) {
      // The same agent changed the profile twice at the same moment. Either both wrote the same area (a unique
      // key clash), or the database aborted one of the two transactions (a deadlock or a write conflict). Nothing
      // of the aborted one was written, and the answer is the same: another save came first, try again.
      if (isUniqueConstraintError(err) || isTransactionConflictError(err)) {
        throw new AppError(AGENT_PROFILE_ERROR_CONFLICT, 409)
      }
      throw err
    }

    if (!result.found) {
      throw new AppError(AGENT_ERROR_NO_PROFILE, 409)
    }

    if (!result.agencyFound) {
      throw new AppError(ADMIN_ERROR_AGENCY_NOT_FOUND, 404)
    }

    return { profile: toOwnAgentProfile(result.row) }
  },
}
