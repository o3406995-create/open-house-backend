// An agency as the repository reads it
export interface AgencyDirectoryRow {
  agency_id: number
  name: string
  address: string | null
  suburb: string | null
  state: string | null
  postcode: string | null
  phone: string | null
  email: string | null
  website: string | null
  _count: { agents: number }
}

// Built field by field on purpose: only these fields may leave, and none of them is about an agent
export function toAgencyListItem(row: AgencyDirectoryRow) {
  return {
    agencyId: row.agency_id,
    name: row.name,
    address: row.address,
    suburb: row.suburb,
    state: row.state,
    postcode: row.postcode,
    phone: row.phone,
    email: row.email,
    website: row.website,
    agentCount: row._count.agents,
  }
}
