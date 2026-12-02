import { adminAgentRepository, type AdminAgentRecord } from "../repositories/adminAgent.repository.js"
import type { AgencyChange } from "../repositories/agencyChoice.js"
import { AppError } from "../lib/AppError.js"
import { isTransactionConflictError, isUniqueConstraintError } from "../helper/prismaErrors.js"
import { toAdminAgent } from "../mappers/adminAgentMapper.js"
import { userAccountService } from "./userAccount.service.js"
import { AGENT_ERROR_NOT_FOUND } from "../constants/agentDirectory.js"
import { ADMIN_ERROR_AGENCY_NOT_FOUND, ADMIN_ERROR_EMAIL_TAKEN } from "../constants/admin.js"
import { AGENT_PROFILE_ERROR_CONFLICT } from "../constants/agentProfile.js"
import type { UpdateAdminAgentInput } from "../validators/adminAgent.validator.js"

function toAgencyChange(input: UpdateAdminAgentInput): AgencyChange {
  if (input.agencyId !== undefined) return { kind: "existing", agencyId: input.agencyId }
  if (input.agency !== undefined) return { kind: "new", agency: input.agency }

  return { kind: "keep" }
}

// The names of the answer become the names of the columns. A field that is not given stays undefined, and is not written.
function toRecord(input: UpdateAdminAgentInput): AdminAgentRecord {
  return {
    name: input.name,
    email: input.email,
    phone: input.phone,
    status: input.status,
    license_number: input.licenseNumber,
    contact_email: input.contactEmail,
    bio: input.bio,
    profile_image: input.profileImage,
    website: input.website,
    published: input.published,
    serviceAreas: input.serviceAreas,
    agency: toAgencyChange(input),
  }
}

export const adminAgentService = {
  // The agent as an admin sees it. A deleted account, or an id that is not an agent, is "not found".
  get: async (agentId: number) => {
    const row = await adminAgentRepository.findById(agentId)

    if (!row) {
      throw new AppError(AGENT_ERROR_NOT_FOUND, 404)
    }

    return { agent: toAdminAgent(row) }
  },

  // Changes what is given, in one transaction, and answers the agent as it is afterwards
  update: async (agentId: number, input: UpdateAdminAgentInput) => {
    let result: Awaited<ReturnType<typeof adminAgentRepository.update>>

    try {
      result = await adminAgentRepository.update(agentId, toRecord(input))
    } catch (err) {
      // Two changes at the same moment: a clash of a unique key (an area, or an e-mail that was taken in between), or one of
      // the two transactions was aborted. Nothing of the aborted one was written; trying again gives the clear answer.
      if (isUniqueConstraintError(err) || isTransactionConflictError(err)) {
        throw new AppError(AGENT_PROFILE_ERROR_CONFLICT, 409)
      }
      throw err
    }

    if (result.kind === "not_found") {
      throw new AppError(AGENT_ERROR_NOT_FOUND, 404)
    }

    if (result.kind === "email_taken") {
      throw new AppError(ADMIN_ERROR_EMAIL_TAKEN, 409)
    }

    if (result.kind === "agency_not_found") {
      throw new AppError(ADMIN_ERROR_AGENCY_NOT_FOUND, 404)
    }

    return { agent: toAdminAgent(result.row) }
  },

  // Deletes the account of an agent the way every account is deleted (userAccountService): the account is marked as deleted,
  // in one statement, and nothing else is touched. The profile, the areas and the tracked properties stay in the tables, but
  // nothing can reach them any more: login, sessions, the public directory and the public profile all need an account that
  // is not deleted. An id that is not an agent, a deleted agent, and an agent that another request deleted a moment ago all
  // answer 404.
  remove: async (agentId: number) => {
    const userId = await adminAgentRepository.findUserId(agentId)

    if (userId === null) {
      throw new AppError(AGENT_ERROR_NOT_FOUND, 404)
    }

    try {
      await userAccountService.deleteUser(userId)
    } catch (err) {
      // Deleted by another request between the look and the write: the same answer as for an agent that is not there
      if (err instanceof AppError && err.statusCode === 404) {
        throw new AppError(AGENT_ERROR_NOT_FOUND, 404)
      }
      throw err
    }
  },
}
