// A profile as the repository reads it
export interface AgentProfileRow {
  agent_id: number
  bio: string | null
  profile_image: string | null
  website: string | null
  license_number: string
  user: { name: string; phone: string | null }
  agency: {
    agency_id: number
    name: string
    address: string | null
    suburb: string | null
    state: string | null
    postcode: string | null
    phone: string | null
    email: string | null
    website: string | null
  }
}

// Built field by field on purpose: only these fields may leave, and none of them is the login or a secret of the
// account. The phone is the one of the account, and the e-mail is the one of the agency, not of the account.
export function toAgentProfile(row: AgentProfileRow) {
  return {
    agentId: row.agent_id,
    name: row.user.name,
    bio: row.bio,
    profileImage: row.profile_image,
    website: row.website,
    licenseNumber: row.license_number,
    phone: row.user.phone,
    agency: {
      agencyId: row.agency.agency_id,
      name: row.agency.name,
      address: row.agency.address,
      suburb: row.agency.suburb,
      state: row.agency.state,
      postcode: row.agency.postcode,
      phone: row.agency.phone,
      email: row.agency.email,
      website: row.agency.website,
    },
  }
}
