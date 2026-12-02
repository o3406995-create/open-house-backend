// An agent as the repository reads it for an admin
export interface AdminAgentRow {
  agent_id: number
  bio: string | null
  profile_image: string | null
  website: string | null
  license_number: string
  contact_email: string | null
  published: boolean
  created_at: Date
  updated_at: Date
  user: { user_id: number; name: string; email: string; phone: string | null; status: string }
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

// Built field by field on purpose: the password is never read, and so never here. The e-mail of the account is the login
// (an admin sees it), and the contact e-mail is the one that the public profile shows.
export function toAdminAgent(row: AdminAgentRow) {
  return {
    agentId: row.agent_id,
    userId: row.user.user_id,
    name: row.user.name,
    email: row.user.email,
    phone: row.user.phone,
    status: row.user.status,
    licenseNumber: row.license_number,
    contactEmail: row.contact_email,
    bio: row.bio,
    profileImage: row.profile_image,
    website: row.website,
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
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}
