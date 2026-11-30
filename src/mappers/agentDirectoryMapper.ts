// An agent as the repository reads it
export interface AgentDirectoryRow {
  agent_id: number
  bio: string | null
  profile_image: string | null
  website: string | null
  user: { name: string }
  agency: {
    agency_id: number
    name: string
    suburb: string | null
    state: string | null
    postcode: string | null
  }
}

// Built field by field on purpose: only these fields may leave, and none of them is a way to reach the account
export function toAgentListItem(row: AgentDirectoryRow) {
  return {
    agentId: row.agent_id,
    name: row.user.name,
    bio: row.bio,
    profileImage: row.profile_image,
    website: row.website,
    agency: {
      agencyId: row.agency.agency_id,
      name: row.agency.name,
      suburb: row.agency.suburb,
      state: row.agency.state,
      postcode: row.agency.postcode,
    },
  }
}
