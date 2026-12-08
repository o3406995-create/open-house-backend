import type { PropertyDetailDTO, PropertySearchCriteria } from "../types/property.js"
import { distanceInMeters } from "./distance.js"
import { isAuctionListing } from "./isAuctionListing.js"

export function propertyMatchesCriteria(
  property: PropertyDetailDTO,
  criteria: PropertySearchCriteria,
): boolean {
  if (property.latitude !== null && property.longitude !== null) {
    const distance = distanceInMeters(
      criteria.latitude,
      criteria.longitude,
      property.latitude,
      property.longitude,
    )
    if (distance > criteria.radiusMeters) {
      return false
    }
  }

  if (criteria.minBedrooms !== undefined && property.bedrooms < criteria.minBedrooms) {
    return false
  }
  if (criteria.maxBedrooms !== undefined && property.bedrooms > criteria.maxBedrooms) {
    return false
  }
  if (criteria.minBathrooms !== undefined && property.bathrooms < criteria.minBathrooms) {
    return false
  }
  if (criteria.maxBathrooms !== undefined && property.bathrooms > criteria.maxBathrooms) {
    return false
  }
  if (
    criteria.minPrice !== undefined &&
    property.price !== null &&
    property.price < criteria.minPrice
  ) {
    return false
  }
  if (
    criteria.maxPrice !== undefined &&
    property.price !== null &&
    property.price > criteria.maxPrice
  ) {
    return false
  }
  if (
    criteria.propertyType &&
    property.propertyType.toLowerCase() !== criteria.propertyType.toLowerCase()
  ) {
    return false
  }

  // Auction only: keep the listings that show an auction as their price.
  if (criteria.auctionOnly === true && !isAuctionListing(property.displayPrice)) {
    return false
  }

  // The dates are about the open houses: keep a property that has one (not cancelled) that overlaps the window.
  // Both ends are inclusive, and one end alone is enough. Domain gets the same dates as inspectionFrom / inspectionTo.
  if (criteria.startDate !== undefined || criteria.endDate !== undefined) {
    const hasOpenHouseInWindow = property.openHouses.some(
      (openHouse) =>
        openHouse.status !== "CANCELLED" &&
        (criteria.startDate === undefined || openHouse.endDatetime >= criteria.startDate) &&
        (criteria.endDate === undefined || openHouse.startDatetime <= criteria.endDate),
    )
    if (!hasOpenHouseInWindow) {
      return false
    }
  }

  return true
}
