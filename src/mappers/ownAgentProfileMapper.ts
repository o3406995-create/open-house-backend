// The profile of an agent as the repository reads it for the agent
export interface OwnAgentProfileRow {
  agent_id: number
  bio: string | null
  profile_image: string | null
  website: string | null
  license_number: string
  contact_email: string | null
  published: boolean
  user: { name: string; email: string; phone: string | null }
  serviceAreas: { area: string }[]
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

// Built field by field on purpose. This is what the agent sees of their own profile, so the e-mail of the account
// (the login) is in it, read only; the password, the status and the role are never read, and so never here. The
// public profile has its own mapper, which has no login in it.
export function toOwnAgentProfile(row: OwnAgentProfileRow) {
  return {
    agentId: row.agent_id,
    name: row.user.name,
    email: row.user.email,
    phone: row.user.phone,
    contactEmail: row.contact_email,
    bio: row.bio,
    profileImage: row.profile_image,
    website: row.website,
    licenseNumber: row.license_number,
    published: row.published,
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
