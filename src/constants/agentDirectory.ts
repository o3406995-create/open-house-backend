export const AGENT_ERROR_AGENCY_ID = "agencyId must be a positive integer"
export const AGENT_ERROR_ID = "id must be a positive integer"
// The same answer for an agent that does not exist, one that is disabled or deleted, and an account that is not an
// agent, so that nothing can be learned about an account by asking for its id
export const AGENT_ERROR_NOT_FOUND = "Agent not found"
