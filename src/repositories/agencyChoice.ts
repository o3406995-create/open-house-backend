import { findSameAgency } from "../helper/agency.js"
import type { AgencyInput } from "../validators/admin.validator.js"

// What happens to the agency of a profile: it stays, it is another one that exists, or it is a new one
export type AgencyChange =
  | { kind: "keep" }
  | { kind: "existing"; agencyId: number }
  | { kind: "new"; agency: AgencyInput }

// A new agency as it is written: null for what was not given
export interface NewAgencyData {
  name: string
  address: string | null
  suburb: string
  state: string
  postcode: string
  phone: string | null
  email: string | null
  website: string | null
}

// The three things that finding or making an agency needs from the database. The transaction that holds them decides how
// they are asked, so that this works in any of them.
export interface AgencyOperations {
  findById: (agencyId: number) => Promise<{ agency_id: number } | null>
  findByPostcode: (postcode: string) => Promise<{ agency_id: number; name: string }[]>
  create: (data: NewAgencyData) => Promise<{ agency_id: number }>
}

export type AgencyResolution = { found: true; agencyId: number } | { found: false }

export function toNewAgencyData(input: AgencyInput): NewAgencyData {
  return {
    name: input.name,
    address: input.address ?? null,
    suburb: input.suburb,
    state: input.state,
    postcode: input.postcode,
    phone: input.phone ?? null,
    email: input.email ?? null,
    website: input.website ?? null,
  }
}

// The id of the agency that a profile belongs to after the change. found = false when the agency that was asked for does
// not exist. A new agency whose name (compared without regard to capitals and spacing) is already taken in the same
// postcode is not made twice: the one that exists is used. That comparison is done in code and not in the query, because
// whether two spellings are equal in the database depends on its collation.
export async function resolveAgency(
  currentAgencyId: number,
  change: AgencyChange,
  operations: AgencyOperations,
): Promise<AgencyResolution> {
  if (change.kind === "keep") return { found: true, agencyId: currentAgencyId }

  if (change.kind === "existing") {
    const existing = await operations.findById(change.agencyId)

    return existing ? { found: true, agencyId: existing.agency_id } : { found: false }
  }

  const candidates = await operations.findByPostcode(change.agency.postcode)
  const same = findSameAgency(candidates, change.agency.name)

  if (same) return { found: true, agencyId: same.agency_id }

  const made = await operations.create(toNewAgencyData(change.agency))

  return { found: true, agencyId: made.agency_id }
}
