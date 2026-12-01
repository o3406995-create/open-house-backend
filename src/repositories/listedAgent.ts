import { AGENCY_LISTED_ROLE, AGENCY_LISTED_STATUS } from "../constants/agency.js"

// An agent that can be listed in a public directory: a published profile of an agent account that is active and not deleted. The
// list of agencies and the search of agents both use it, so that the two can never disagree about who is listed.
export const LISTED_AGENT = {
  published: true,
  user: { role: AGENCY_LISTED_ROLE, status: AGENCY_LISTED_STATUS, is_deleted: false },
} as const
