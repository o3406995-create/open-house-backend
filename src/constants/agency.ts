// The area that the list of agencies is asked for: a suburb or a postcode, as the search box takes them
export const AGENCY_AREA_MIN_LENGTH = 2
export const AGENCY_AREA_MAX_LENGTH = 100

// Four digits are a postcode. Other runs of digits (41, 410, 41011) are neither a postcode nor a suburb.
export const AGENCY_POSTCODE_PATTERN = /^\d{4}$/
export const AGENCY_DIGITS_PATTERN = /^\d+$/

export const AGENCY_ERROR_AREA = "area must be a suburb name of at least 2 letters or a postcode of 4 digits"

// An agency is listed when it has at least one agent whose account can be used: an agent account that is
// active and not deleted (the check at login looks only at "deleted"; a public list is stricter)
export const AGENCY_LISTED_ROLE = "AGENT" as const
export const AGENCY_LISTED_STATUS = "ACTIVE" as const
