import { normalizeAgencyName } from "./agency.js"
import {
  AGENCY_AREA_MAX_LENGTH,
  AGENCY_AREA_MIN_LENGTH,
  AGENCY_DIGITS_PATTERN,
  AGENCY_POSTCODE_PATTERN,
} from "../constants/agency.js"

// What the agencies are asked for: one postcode, or the beginning of the name of a suburb
export type Area = { kind: "postcode"; postcode: string } | { kind: "suburb"; prefix: string }

export interface AgencyPlace {
  postcode: string | null
  suburb: string | null
}

// The area of the request, or null when it is neither a suburb nor a postcode. The text is compared the way
// the names of agencies are: no space at the ends, runs of white space as one space, no difference between
// capitals and small letters.
export function parseArea(value: string): Area | null {
  const text = normalizeAgencyName(value)

  if (text.length > AGENCY_AREA_MAX_LENGTH) return null
  if (AGENCY_POSTCODE_PATTERN.test(text)) return { kind: "postcode", postcode: text }
  if (AGENCY_DIGITS_PATTERN.test(text)) return null
  if (text.length < AGENCY_AREA_MIN_LENGTH) return null

  return { kind: "suburb", prefix: text }
}

// Whether an agency is in the area. A postcode must be the same; a suburb is matched on the beginning of its
// name, so "west" finds "West End". It is done here and not in the database, because whether capitals count
// there depends on the collation (the local MySQL says no, TiDB says yes).
export function matchesArea(area: Area, agency: AgencyPlace): boolean {
  if (area.kind === "postcode") return (agency.postcode ?? "").trim() === area.postcode

  return normalizeAgencyName(agency.suburb ?? "").startsWith(area.prefix)
}

// By name as it is compared, and the one that was made first when two have the same name; the list that was
// given is left as it was
export function sortAgenciesByName<T extends { agency_id: number; name: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const nameA = normalizeAgencyName(a.name)
    const nameB = normalizeAgencyName(b.name)

    if (nameA < nameB) return -1
    if (nameA > nameB) return 1
    return a.agency_id - b.agency_id
  })
}
