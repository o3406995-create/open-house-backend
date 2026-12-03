import { describe, it, expect } from "@jest/globals"
import { toPropertyRecord } from "../mappers/propertyRecordMapper.js"
import { PROPERTY_STATUS_ACTIVE, PROPERTY_THUMBNAIL_MAX_LENGTH } from "../constants/savedProperty.js"
import type { PropertyDetailDTO } from "../types/property.js"

const detail = (overrides: Partial<PropertyDetailDTO> = {}): PropertyDetailDTO => ({
  externalId: "mock-1",
  source: "mock",
  address: "12 Example Street, Brisbane",
  suburb: "Brisbane",
  state: "QLD",
  postcode: "4000",
  price: 650000,
  displayPrice: "$650,000",
  bedrooms: 3,
  bathrooms: 2,
  carSpaces: 2,
  propertyType: "House",
  latitude: -27.4698,
  longitude: 153.0251,
  thumbnailUrl: "https://example.com/first.jpg",
  openHouses: [],
  landSizeSqm: 603,
  description: "A lovely house.",
  listingUrl: "https://example.com/mock-1",
  images: ["https://example.com/first.jpg", "https://example.com/second.jpg"],
  agent: null,
  ...overrides,
})

describe("toPropertyRecord: the thumbnail", () => {
  it("keeps the address of the first picture, the one that the saved list shows", () => {
    expect(toPropertyRecord(detail()).thumbnail_url).toBe("https://example.com/first.jpg")
  })

  it("takes the first picture even when the thumbnail of the summary is another one", () => {
    const record = toPropertyRecord(detail({ thumbnailUrl: "https://example.com/other.jpg" }))

    expect(record.thumbnail_url).toBe("https://example.com/first.jpg")
  })

  it("uses the thumbnail of the summary when there are no pictures", () => {
    expect(toPropertyRecord(detail({ images: [] })).thumbnail_url).toBe("https://example.com/first.jpg")
  })

  it("is null when there is no picture and no thumbnail", () => {
    expect(toPropertyRecord(detail({ images: [], thumbnailUrl: null })).thumbnail_url).toBeNull()
  })

  it("keeps an address of the longest length, and leaves out one that is longer: the database would refuse the row", () => {
    const base = "https://example.com/"
    const longest = base + "a".repeat(PROPERTY_THUMBNAIL_MAX_LENGTH - base.length)
    const tooLong = longest + "a"

    expect(toPropertyRecord(detail({ images: [longest] })).thumbnail_url).toBe(longest)
    expect(toPropertyRecord(detail({ images: [tooLong] })).thumbnail_url).toBeNull()
  })
})

describe("toPropertyRecord: the rest of the columns", () => {
  it("copies the columns of the snapshot", () => {
    expect(toPropertyRecord(detail())).toMatchObject({
      external_id: "mock-1",
      source: "mock",
      address: "12 Example Street, Brisbane",
      display_price: "$650,000",
      description: "A lovely house.",
      listing_url: "https://example.com/mock-1",
    })
  })

  it("rounds the price, because the column is an integer, and keeps a price that is null", () => {
    expect(toPropertyRecord(detail({ price: 650000.6 })).price).toBe(650001)
    expect(toPropertyRecord(detail({ price: null })).price).toBeNull()
  })

  it("marks the property as active", () => {
    expect(toPropertyRecord(detail()).status).toBe(PROPERTY_STATUS_ACTIVE)
  })

  it("has exactly these columns: the pictures, the agent and the open houses are not stored in it", () => {
    expect(Object.keys(toPropertyRecord(detail())).sort()).toEqual([
      "address",
      "bathrooms",
      "bedrooms",
      "description",
      "display_price",
      "external_id",
      "latitude",
      "listing_url",
      "longitude",
      "postcode",
      "price",
      "property_type",
      "source",
      "state",
      "status",
      "suburb",
      "thumbnail_url",
    ])
  })
})
