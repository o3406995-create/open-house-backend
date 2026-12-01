import { AGENCY_EMAIL_MAX_LENGTH } from "./admin.js"

export const AGENT_PROFILE_BIO_MAX_LENGTH = 2000
export const AGENT_PROFILE_URL_MAX_LENGTH = 2048
export const AGENT_PROFILE_MAX_SERVICE_AREAS = 20

// Only these kinds of address become a link or a picture: anything else (javascript:, data:) could run code in the
// page that shows it
export const AGENT_PROFILE_WEB_PROTOCOLS = ["http:", "https:"] as const

export const AGENT_PROFILE_ERROR_EMAIL = `contactEmail must be an e-mail address of at most ${AGENCY_EMAIL_MAX_LENGTH} characters, or null`
export const AGENT_PROFILE_ERROR_BIO = `bio must be at most ${AGENT_PROFILE_BIO_MAX_LENGTH} characters, or null`
export const AGENT_PROFILE_ERROR_IMAGE = "profileImage must be a link that starts with http:// or https://, or null"
export const AGENT_PROFILE_ERROR_WEBSITE = "website must be a link that starts with http:// or https://, or null"
export const AGENT_PROFILE_ERROR_AREAS = `serviceAreas must be a list of at most ${AGENT_PROFILE_MAX_SERVICE_AREAS} suburbs (at least 2 letters) or postcodes (4 digits)`
export const AGENT_PROFILE_ERROR_PUBLISHED = "published must be true or false"
export const AGENT_PROFILE_ERROR_AGENCY_BOTH = "Give agencyId or agency, not both. Give neither to keep the agency."
export const AGENT_PROFILE_ERROR_CONFLICT = "The profile was changed at the same time. Try again."
