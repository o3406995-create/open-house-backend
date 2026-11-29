import type { OpenHouseDTO } from "../types/property.js"

// What is stored of an open house, as far as the data source can change it
export interface StoredOpenHouse {
  external_id: string | null
  start_datetime: Date
  end_datetime: Date
  status: string
}

// True when the data source lists an open house with another time or another state than the one that is
// stored. The dates are compared as the moments they are, not as objects.
export function isChanged(stored: StoredOpenHouse, listed: OpenHouseDTO): boolean {
  return (
    stored.start_datetime.getTime() !== listed.startDatetime.getTime() ||
    stored.end_datetime.getTime() !== listed.endDatetime.getTime() ||
    stored.status !== listed.status
  )
}
