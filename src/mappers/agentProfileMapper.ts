// A profile as the repository reads it
export interface AgentProfileRow {
  agent_id: number
  bio: string | null
  profile_image: string | null
  website: string | null
  license_number: string
  contact_email: string | null
  serviceAreas: { area: string }[]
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
// account. The phone is the one of the account. The e-mail of the profile is a contact address that the agent
// chose, and the e-mail of the agency is the one of the agency: neither is the e-mail of the account.
export function toAgentProfile(row: AgentProfileRow) {
  return {
    agentId: row.agent_id,
    name: row.user.name,
    bio: row.bio,
    profileImage: row.profile_image,
    website: row.website,
    licenseNumber: row.license_number,
    phone: row.user.phone,
    contactEmail: row.contact_email,
    serviceAreas: row.serviceAreas.map((item) => item.area),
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
