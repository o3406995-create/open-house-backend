import type { PropertyDataProvider } from "./propertyDataProvider.js"
import type { PropertyDetailDTO, PropertySearchCriteria, PropertySummaryDTO } from "../types/property.js"
import { mapSearchResultToDTO, mapDetailToDTO } from "../mappers/domainPropertyMapper.js"
import { AppError } from "../lib/AppError.js"
import { isAuctionListing } from "../helper/isAuctionListing.js"
import {
  DEFAULT_DOMAIN_API_BASE_URL,
  DEFAULT_DOMAIN_AUTH_URL,
  DOMAIN_ERROR_AUTH_FAILED,
  DOMAIN_ERROR_AUTH_REJECTED,
  DOMAIN_ERROR_BAD_RESPONSE,
  DOMAIN_ERROR_RATE_LIMITED,
  DOMAIN_ERROR_REQUEST_FAILED,
  DOMAIN_ERROR_TIMEOUT,
  DOMAIN_ERROR_UNREACHABLE,
  DOMAIN_MAX_PAGE_SIZE,
  DOMAIN_REQUEST_TIMEOUT_MS,
  DOMAIN_TIMEOUT_ERROR_NAMES,
} from "../constants/domainApi.js"

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

const AUTH_URL = process.env.DOMAIN_AUTH_URL || DEFAULT_DOMAIN_AUTH_URL
const API_BASE_URL = process.env.DOMAIN_API_BASE_URL || DEFAULT_DOMAIN_API_BASE_URL

let cachedToken: { value: string; expiresAt: number } | null = null

// Whether an error says that the request was given up (the timeout of the request, or an abort). Looked at by its name: the
// error is made by the runtime, and its class is not always the one of this module.
function isTimeout(err: unknown): boolean {
  return typeof err === "object" && err !== null && "name" in err && DOMAIN_TIMEOUT_ERROR_NAMES.includes(String(err.name))
}

// Every request to the data source goes through here, so that none of them can wait for ever, and none of them fails with an
// error that is not about the data source: it is out of reach (502) or it is too slow (504).
async function requestDomain(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(DOMAIN_REQUEST_TIMEOUT_MS) })
  } catch (err) {
    throw isTimeout(err) ? new AppError(DOMAIN_ERROR_TIMEOUT, 504) : new AppError(DOMAIN_ERROR_UNREACHABLE, 502)
  }
}

// The body of an answer. The same timeout covers reading it, so a slow body is a 504 too; a body that is not JSON is a 502.
async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch (err) {
    throw isTimeout(err) ? new AppError(DOMAIN_ERROR_TIMEOUT, 504) : new AppError(DOMAIN_ERROR_BAD_RESPONSE, 502)
  }
}

function isToken(value: unknown): value is { access_token: string; expires_in: number } {
  if (typeof value !== "object" || value === null) return false

  const { access_token, expires_in } = value as Record<string, unknown>

  return typeof access_token === "string" && access_token !== "" && typeof expires_in === "number"
}

async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.value
  }

  const clientId = requireEnv("DOMAIN_CLIENT_ID")
  const clientSecret = requireEnv("DOMAIN_CLIENT_SECRET")

  const response = await requestDomain(AUTH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64"),
    },
    body: "grant_type=client_credentials&scope=api_listings_read",
  })

  if (!response.ok) {
    throw new AppError(DOMAIN_ERROR_AUTH_FAILED, 502)
  }

  const data = await readJson(response)

  if (!isToken(data)) {
    throw new AppError(DOMAIN_ERROR_BAD_RESPONSE, 502)
  }

  // Cache the token, expiring 60 seconds early as a safety buffer
  cachedToken = {
    value: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000 - 60_000,
  }

  return cachedToken.value
}

async function domainFetch(path: string, init?: RequestInit, allowNotFound = false): Promise<Response> {
  const token = await getAccessToken()

  const response = await requestDomain(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...init?.headers,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  })

  // A listing that is not there is an answer, not a failure: the caller says what it means (getById answers null)
  if (allowNotFound && response.status === 404) {
    return response
  }
  if (response.status === 401) {
    throw new AppError(DOMAIN_ERROR_AUTH_REJECTED, 502)
  }
  if (response.status === 429) {
    throw new AppError(DOMAIN_ERROR_RATE_LIMITED, 503)
  }
  if (!response.ok) {
    throw new AppError(DOMAIN_ERROR_REQUEST_FAILED(response.status), 502)
  }

  return response
}

function buildSearchBody(criteria: PropertySearchCriteria) {
  return {
    listingType: "Sale",
    ...(criteria.auctionOnly ? { pageSize: DOMAIN_MAX_PAGE_SIZE } : {}),
    minBedrooms: criteria.minBedrooms,
    maxBedrooms: criteria.maxBedrooms,
    minBathrooms: criteria.minBathrooms,
    maxBathrooms: criteria.maxBathrooms,
    minPrice: criteria.minPrice,
    maxPrice: criteria.maxPrice,
    propertyTypes: criteria.propertyType ? [criteria.propertyType] : undefined,
    inspectionFrom: criteria.startDate?.toISOString(),
    inspectionTo: criteria.endDate?.toISOString(),
    geoWindow: {
      circle: {
        center: { lat: criteria.latitude, lon: criteria.longitude },
        radiusInMeters: criteria.radiusMeters,
      },
    },
  }
}

export const domainPropertyProvider: PropertyDataProvider = {
  search: async (criteria: PropertySearchCriteria): Promise<PropertySummaryDTO[]> => {
    const response = await domainFetch("/listings/residential/_search", {
      method: "POST",
      body: JSON.stringify(buildSearchBody(criteria)),
    })

    const body = await readJson(response)

    if (!Array.isArray(body)) {
      throw new AppError(DOMAIN_ERROR_BAD_RESPONSE, 502)
    }

    const results = body as Array<{ type: string; listing?: unknown }>

    // Only PropertyListing items are handled for now; Project (grouped apartment) results are skipped
    return results
      .filter((item) => item.type === "PropertyListing" && item.listing)
      .map((item) => mapSearchResultToDTO(item as Parameters<typeof mapSearchResultToDTO>[0]))
      // The search of Domain has no auction filter that is used here, so the auctions are picked out of what comes back. That is one page
      // (the largest is asked for, see buildSearchBody), so an area with more listings than that can still lose some auctions.
      .filter((property) => !criteria.auctionOnly || isAuctionListing(property.displayPrice))
  },

  getById: async (externalId: string): Promise<PropertyDetailDTO | null> => {
    const response = await domainFetch(`/listings/${externalId}`, undefined, true)

    if (response.status === 404) {
      return null
    }

    const detail = await readJson(response)
    return mapDetailToDTO(detail as Parameters<typeof mapDetailToDTO>[0])
  },
}