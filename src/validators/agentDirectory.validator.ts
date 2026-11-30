import { z } from "zod"
import { listAgenciesSchema } from "./agency.validator.js"
import { positiveIntIdSchema } from "./positiveIntId.js"
import { AGENT_ERROR_AGENCY_ID } from "../constants/agentDirectory.js"

// The agents are asked for like the agencies (an area, a page and a page size: the same schema, so that the two
// lists never disagree) and, if wished, for the agents of one agency
export const listAgentsSchema = listAgenciesSchema.extend({
  agencyId: positiveIntIdSchema(AGENT_ERROR_AGENCY_ID).optional(),
})

export type ListAgentsInput = z.infer<typeof listAgentsSchema>
