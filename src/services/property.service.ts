import { AppError } from "../lib/AppError.js"
import { domainPropertyProvider } from "../providers/domainPropertyProvider.js"
import { mockPropertyProvider } from "../providers/mockPropertyProvider.js"
import type { PropertyDataProvider } from "../providers/propertyDataProvider.js"
import type {
  PropertyDetailDTO,
  PropertyDetailResponseDTO,
  PropertySearchCriteria,
  PropertySource,
} from "../types/property.js"
import type { PropertySearchInput } from "../validators/property.validator.js"
import {
  PROPERTY_DATA_SOURCE_ENV,
  PROPERTY_DATA_SOURCE_DOMAIN,
  PROPERTY_ERROR_NOT_FOUND,
} from "../constants/property.js"
import { SOURCE_DOMAIN, SOURCE_MOCK } from "../constants/domain.js"
import { openHouseNotificationService } from "./openHouseNotification.service.js"
import { agentProfileRepository } from "../repositories/agentProfile.repository.js"

function propertyProvider(): PropertyDataProvider {
  if (process.env[PROPERTY_DATA_SOURCE_ENV] === PROPERTY_DATA_SOURCE_DOMAIN) {
    return domainPropertyProvider
  }
  return mockPropertyProvider
}

function toCriteria(input: PropertySearchInput): PropertySearchCriteria {
  return {
    latitude: input.latitude,
    longitude: input.longitude,
    radiusMeters: input.radiusMeters,
    ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
    ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
    ...(input.minPrice !== undefined ? { minPrice: input.minPrice } : {}),
    ...(input.maxPrice !== undefined ? { maxPrice: input.maxPrice } : {}),
    ...(input.minBedrooms !== undefined ? { minBedrooms: input.minBedrooms } : {}),
    ...(input.maxBedrooms !== undefined ? { maxBedrooms: input.maxBedrooms } : {}),
    ...(input.minBathrooms !== undefined ? { minBathrooms: input.minBathrooms } : {}),
    ...(input.maxBathrooms !== undefined ? { maxBathrooms: input.maxBathrooms } : {}),
    ...(input.propertyType !== undefined ? { propertyType: input.propertyType } : {}),
    ...(input.auctionOnly !== undefined ? { auctionOnly: input.auctionOnly } : {}),
  }
}

// Records the open houses a data source just returned, which tells the people who saved the
// property about new ones. A failure is only logged: reading a property must never fail because
// of it.
async function noteOpenHouses(property: PropertyDetailDTO): Promise<void> {
  try {
    await openHouseNotificationService.recordOpenHouses(
      { source: property.source, externalId: property.externalId },
      property.openHouses,
    )
  } catch (err) {
    console.error(`Could not record the open houses of ${property.externalId}:`, err)
  }
}

// The id of the agent of this platform that the e-mail of the listing agent belongs to, or null. The comparison is on the
// public contact e-mail of a listed profile; the e-mail is tried as it came and in lower case, because the database may
// compare without ignoring case. Like noteOpenHouses it must never make reading a property fail.
async function findPlatformAgentId(externalId: string, email: string | null): Promise<number | null> {
  const trimmed = email?.trim() ?? ""
  if (trimmed === "") return null
  try {
    const row = await agentProfileRepository.findListedIdByContactEmail([...new Set([trimmed, trimmed.toLowerCase()])])
    return row ? row.agent_id : null
  } catch (err) {
    // The listing is named, not the e-mail: an e-mail address is personal data and stays out of the log
    console.error(`Could not look up the agent profile of ${externalId}:`, err)
    return null
  }
}

export const propertyService = {
  search: (input: PropertySearchInput) => {
    return propertyProvider().search(toCriteria(input))
  },

  // The data source the service currently reads from
  getActiveSource: (): PropertySource => {
    return propertyProvider() === domainPropertyProvider ? SOURCE_DOMAIN : SOURCE_MOCK
  },

  // Like getById, but returns null instead of throwing when the listing does not exist
  findById: async (externalId: string) => {
    const property = await propertyProvider().getById(externalId)
    if (property) await noteOpenHouses(property)
    return property
  },

  // Fetches through the active provider on every request. The open houses it returns are also
  // recorded (see noteOpenHouses), before the answer goes back.
  // All open houses are returned; callers group them into past/upcoming themselves.
  getById: async (externalId: string) => {
    const property = await propertyProvider().getById(externalId)
    if (!property) {
      throw new AppError(PROPERTY_ERROR_NOT_FOUND, 404)
    }
    await noteOpenHouses(property)
    return property
  },

  // What the details endpoint answers: the property, with the id of the agent profile on this platform (if any) added
  // to the listing agent.
  getDetails: async (externalId: string): Promise<PropertyDetailResponseDTO> => {
    const property = await propertyService.getById(externalId)
    if (!property.agent) return { ...property, agent: null }
    return { ...property, agent: { ...property.agent, agentId: await findPlatformAgentId(property.externalId, property.agent.email) } }
  },
}
