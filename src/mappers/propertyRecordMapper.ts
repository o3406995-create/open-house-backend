import type { PropertyDetailDTO } from "../types/property.js"
import { PROPERTY_STATUS_ACTIVE, PROPERTY_THUMBNAIL_MAX_LENGTH } from "../constants/savedProperty.js"

// Columns of the local Property table that hold a snapshot of an external listing
export interface PropertyRecordInput {
  external_id: string
  source: string
  address: string
  suburb: string
  state: string
  postcode: string
  price: number | null
  display_price: string
  bedrooms: number
  bathrooms: number
  property_type: string
  latitude: number | null
  longitude: number | null
  description: string | null
  listing_url: string | null
  // The address of the first picture. The lists of My Open Houses, the tracked properties and the notifications show the
  // stored snapshot and never ask the provider again, so this is what they show. Written by every save of the snapshot.
  // No undefined: this type goes to the database as it is, and the client of the database does not take it.
  thumbnail_url?: string | null
  status: typeof PROPERTY_STATUS_ACTIVE
}

// The first picture, as the saved list shows it; the thumbnail of the summary when there are no pictures. An address that is
// longer than the column is left out (null) rather than stored: a row that the database refuses would stop the save.
function thumbnailOf(detail: PropertyDetailDTO): string | null {
  const url = detail.images[0] ?? detail.thumbnailUrl ?? null

  return url !== null && url.length <= PROPERTY_THUMBNAIL_MAX_LENGTH ? url : null
}

export function toPropertyRecord(detail: PropertyDetailDTO): PropertyRecordInput {
  return {
    external_id: detail.externalId,
    source: detail.source,
    address: detail.address,
    suburb: detail.suburb,
    state: detail.state,
    postcode: detail.postcode,
    // The column is an integer
    price: detail.price === null ? null : Math.round(detail.price),
    display_price: detail.displayPrice,
    bedrooms: detail.bedrooms,
    bathrooms: detail.bathrooms,
    property_type: detail.propertyType,
    latitude: detail.latitude,
    longitude: detail.longitude,
    description: detail.description,
    listing_url: detail.listingUrl,
    thumbnail_url: thumbnailOf(detail),
    status: PROPERTY_STATUS_ACTIVE,
  }
}