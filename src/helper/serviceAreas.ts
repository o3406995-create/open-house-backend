import { normalizeAgencyName } from "./agency.js"
import { parseArea } from "./agencyArea.js"

// The text of an area as it is kept: no space at the ends and one space between words, with the capitals as they
// were typed. Null when it is neither a suburb nor a postcode (the rules of the search by area).
export function toServiceAreaText(value: string): string | null {
  if (parseArea(value) === null) return null

  return value.trim().replace(/\s+/g, " ")
}

// The list without the areas that are there twice (capitals and spacing do not matter), in the order that it came
// and with the first spelling kept. Done here and not by the database, because whether two spellings are equal there
// depends on the collation.
export function uniqueAreas(list: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []

  for (const item of list) {
    const key = normalizeAgencyName(item)
    if (seen.has(key)) continue

    seen.add(key)
    result.push(item)
  }

  return result
}
