export const DEFAULT_DOMAIN_AUTH_URL = "https://auth.domain.com.au/v1/connect/token"
export const DEFAULT_DOMAIN_API_BASE_URL = "https://api.domain.com.au/v1"

// How long a request to the data source may take before it is given up. A data source that stops answering would otherwise hold
// the request of the visitor open for ever.
export const DOMAIN_REQUEST_TIMEOUT_MS = 10_000

// The largest page that Domain gives for a search (the default is 20). Every search asks for it, so that a search shows as many
// listings as Domain gives at once, and so that the auction filter (applied here afterwards) has as much as possible to pick from.
export const DOMAIN_MAX_PAGE_SIZE = 100

// The names that a request that was given up carries (the timeout of the request, or an abort)
export const DOMAIN_TIMEOUT_ERROR_NAMES: readonly string[] = ["TimeoutError", "AbortError"]

// What is answered when the data source is wrong, slow or out of reach: the fault is in the data source, not in the request
export const DOMAIN_ERROR_AUTH_FAILED = "Failed to authenticate with Domain API."
export const DOMAIN_ERROR_AUTH_REJECTED = "Domain API authentication failed."
export const DOMAIN_ERROR_RATE_LIMITED = "Domain API rate limit exceeded."
export const DOMAIN_ERROR_UNREACHABLE = "Domain API could not be reached."
export const DOMAIN_ERROR_TIMEOUT = "Domain API did not answer in time."
export const DOMAIN_ERROR_BAD_RESPONSE = "Domain API sent an answer that could not be read."
export const DOMAIN_ERROR_REQUEST_FAILED = (status: number) => `Domain API request failed with status ${status}.`
