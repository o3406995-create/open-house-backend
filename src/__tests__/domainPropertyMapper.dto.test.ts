import { describe, it, expect } from "@jest/globals"
import { mapDetailToDTO, mapSearchResultToDTO } from "../mappers/domainPropertyMapper.js"
import { PRICE_WITHHELD_LABEL, UNKNOWN_PROPERTY_TYPE } from "../constants/domain.js"
import { mockProperties } from "../mock-data/propertyMockData.js"
import { toSummary } from "../helper/propertySummary.js"

// What the mapper makes of the two answers of Domain (the search and the details): every field of the DTO, what a missing field turns
// into, and that the links and images that are let through are the safe ones. The shapes are the ones the mapper is written for (the field
// names for media, agent and land size are not verified against a real answer yet, see the note in the mapper).
const searchOf = (item: object) => mapSearchResultToDTO(item as Parameters<typeof mapSearchResultToDTO>[0])
const detailOf = (item: object) => mapDetailToDTO(item as Parameters<typeof mapDetailToDTO>[0])

const saturday = { openingTime: "2026-11-28T00:00:00.000Z", closingTime: "2026-11-28T00:30:00.000Z" }
const SATURDAY_ID = "2018123456-1795824000"
const OPEN_HOUSE = {
  externalId: SATURDAY_ID,
  startDatetime: new Date(saturday.openingTime),
  endDatetime: new Date(saturday.closingTime),
  status: "SCHEDULED",
}

const FULL_SEARCH = {
  type: "PropertyListing",
  listing: {
    id: 2018123456,
    priceDetails: { price: 650000, displayPrice: "$650,000" },
    propertyDetails: {
      propertyType: "House",
      bathrooms: 2,
      bedrooms: 3,
      carspaces: 2,
      suburb: "Toowong",
      state: "QLD",
      postcode: "4066",
      displayableAddress: "1 Test Street, Toowong",
      latitude: -27.48,
      longitude: 152.99,
    },
    media: [{ category: "Image", url: "https://img.example.com/1.jpg" }],
    inspectionSchedule: { times: [saturday] },
  },
}
const searchWith = (listing: object) => ({ ...FULL_SEARCH, listing: { ...FULL_SEARCH.listing, ...listing } })
const searchWithDetails = (details: object) =>
  searchWith({ propertyDetails: { ...FULL_SEARCH.listing.propertyDetails, ...details } })

const MINIMAL_SEARCH = {
  type: "PropertyListing",
  listing: {
    id: 5,
    propertyDetails: {
      bathrooms: 1,
      bedrooms: 2,
      suburb: "Toowong",
      state: "QLD",
      postcode: "4066",
      displayableAddress: "5 Test Street, Toowong",
    },
  },
}

const SUMMARY = {
  externalId: "2018123456",
  source: "domain",
  address: "1 Test Street, Toowong",
  suburb: "Toowong",
  state: "QLD",
  postcode: "4066",
  price: 650000,
  displayPrice: "$650,000",
  bedrooms: 3,
  bathrooms: 2,
  carSpaces: 2,
  propertyType: "House",
  latitude: -27.48,
  longitude: 152.99,
  thumbnailUrl: "https://img.example.com/1.jpg",
  openHouses: [OPEN_HOUSE],
}

const FULL_DETAIL = {
  id: 2018123456,
  propertyTypes: ["House", "Townhouse"],
  bathrooms: 2,
  bedrooms: 3,
  carspaces: 2,
  landAreaSqm: 603,
  addressParts: { suburb: "Toowong", stateAbbreviation: "qld", postcode: "4066", displayAddress: "1 Test Street, Toowong" },
  geoLocation: { latitude: -27.48, longitude: 152.99 },
  priceDetails: { price: 650000, displayPrice: "$650,000" },
  description: "<p>A <b>lovely</b> home.</p>  ",
  media: [{ category: "Image", url: "https://img.example.com/1.jpg" }],
  advertiser: {
    name: "Harbour Realty",
    contacts: [{ name: "Sarah Mitchell", photoUrl: "https://img.example.com/sarah.jpg" }, { name: "Second Person" }],
  },
  inspectionDetails: {
    inspections: [{ openingDateTime: saturday.openingTime, closingDateTime: saturday.closingTime }],
  },
  seoUrl: "/house-toowong-qld-4066-2018123456",
}
const detailWith = (changes: object) => ({ ...FULL_DETAIL, ...changes })

const MINIMAL_DETAIL = {
  id: 123,
  bedrooms: 3,
  bathrooms: 2,
  addressParts: { suburb: "Toowong", stateAbbreviation: "qld", postcode: "4066", displayAddress: "1 Test Street, Toowong" },
}

const mock1 = (() => {
  const found = mockProperties.find((property) => property.externalId === "mock-1")
  if (!found) throw new Error("no mock-1")
  return found
})()

describe("mapSearchResultToDTO", () => {
  it("maps every field of a full listing", () => {
    expect(searchOf(FULL_SEARCH)).toEqual(SUMMARY)
  })

  it("gives the id as text", () => {
    expect(searchOf(FULL_SEARCH).externalId).toBe("2018123456")
  })

  it("gives the defaults when the listing has nothing but what is needed", () => {
    expect(searchOf(MINIMAL_SEARCH)).toEqual({
      externalId: "5",
      source: "domain",
      address: "5 Test Street, Toowong",
      suburb: "Toowong",
      state: "QLD",
      postcode: "4066",
      price: null,
      displayPrice: PRICE_WITHHELD_LABEL,
      bedrooms: 2,
      bathrooms: 1,
      carSpaces: null,
      propertyType: UNKNOWN_PROPERTY_TYPE,
      latitude: null,
      longitude: null,
      thumbnailUrl: null,
      openHouses: [],
    })
  })

  it("keeps a position of 0, which is a place and not a missing one", () => {
    const result = searchOf(searchWithDetails({ latitude: 0, longitude: 0 }))

    expect(result.latitude).toBe(0)
    expect(result.longitude).toBe(0)
  })

  it("keeps a price of 0 and 0 car spaces", () => {
    const result = searchOf(searchWith({ priceDetails: { price: 0, displayPrice: "Free" }, propertyDetails: { ...FULL_SEARCH.listing.propertyDetails, carspaces: 0 } }))

    expect(result.price).toBe(0)
    expect(result.carSpaces).toBe(0)
  })

  it("takes the first image that is let through as the thumbnail", () => {
    const result = searchOf(
      searchWith({
        media: [
          { category: "Floorplan", url: "https://img.example.com/plan.jpg" },
          { category: "Image", url: "javascript:alert(1)" },
          { url: "https://img.example.com/nocat.jpg" },
          { category: "Image", url: "https://img.example.com/second.jpg" },
        ],
      }),
    )

    expect(result.thumbnailUrl).toBe("https://img.example.com/nocat.jpg")
  })
})

describe("mapDetailToDTO", () => {
  it("maps every field of a full listing", () => {
    expect(detailOf(FULL_DETAIL)).toEqual({
      ...SUMMARY,
      landSizeSqm: 603,
      description: "A lovely home.",
      listingUrl: "https://www.domain.com.au/house-toowong-qld-4066-2018123456",
      images: ["https://img.example.com/1.jpg"],
      agent: {
        name: "Sarah Mitchell",
        agencyName: "Harbour Realty",
        phone: null,
        email: null,
        photoUrl: "https://img.example.com/sarah.jpg",
      },
    })
  })

  it("gives the state in capitals, and the first of the types of the property", () => {
    const result = detailOf(FULL_DETAIL)

    expect(result.state).toBe("QLD")
    expect(result.propertyType).toBe("House")
  })

  it("gives the defaults when the listing has nothing but what is needed", () => {
    expect(detailOf(MINIMAL_DETAIL)).toEqual({
      externalId: "123",
      source: "domain",
      address: "1 Test Street, Toowong",
      suburb: "Toowong",
      state: "QLD",
      postcode: "4066",
      price: null,
      displayPrice: PRICE_WITHHELD_LABEL,
      bedrooms: 3,
      bathrooms: 2,
      carSpaces: null,
      propertyType: UNKNOWN_PROPERTY_TYPE,
      latitude: null,
      longitude: null,
      thumbnailUrl: null,
      openHouses: [],
      landSizeSqm: null,
      description: null,
      listingUrl: null,
      images: [],
      agent: null,
    })
  })

  it("takes the open houses from the inspections of the details, under the names of the summary", () => {
    expect(detailOf(FULL_DETAIL).openHouses).toEqual([OPEN_HOUSE])
  })

  it("takes the position from the geo location", () => {
    const result = detailOf(detailWith({ geoLocation: { latitude: -1.5, longitude: 2.5 } }))

    expect(result.latitude).toBe(-1.5)
    expect(result.longitude).toBe(2.5)
  })

  it("takes the thumbnail from the same images as the list of images", () => {
    const result = detailOf(FULL_DETAIL)

    expect(result.thumbnailUrl).toBe(result.images[0])
  })

  it.each([
    ["<p>Hello <b>world</b></p>", "Hello world"],
    ["  plain text  ", "plain text"],
    ["a<br/>b", "ab"],
  ])("strips the tags and the spaces around the description %j", (description, expected) => {
    expect(detailOf(detailWith({ description })).description).toBe(expected)
  })

  it("gives null for an empty description", () => {
    expect(detailOf(detailWith({ description: "" })).description).toBeNull()
  })

  it.each([
    ["https://www.domain.com.au/x", "https://www.domain.com.au/x"],
    ["/x", "https://www.domain.com.au/x"],
    ["javascript:alert(1)", null],
    ["http://www.domain.com.au/x", null],
    [undefined, null],
  ])("makes the link %j into %j", (seoUrl, expected) => {
    expect(detailOf(detailWith({ seoUrl })).listingUrl).toBe(expected)
  })

  it("lets through the images of the kind image, whatever its case, and those with no kind, and drops the rest", () => {
    const media = [
      { category: "Floorplan", url: "https://img.example.com/plan.jpg" },
      { category: "Image", url: "javascript:alert(1)" },
      { url: "https://img.example.com/nocat.jpg" },
      { category: "IMAGE", url: "https://img.example.com/upper.jpg" },
      { category: "Image" },
      { category: "Image", url: "/photos/rel.jpg" },
    ]

    expect(detailOf(detailWith({ media })).images).toEqual([
      "https://img.example.com/nocat.jpg",
      "https://img.example.com/upper.jpg",
      "https://www.domain.com.au/photos/rel.jpg",
    ])
  })

  it("gives an empty list of images when there is no media", () => {
    expect(detailOf(detailWith({ media: undefined })).images).toEqual([])
  })
})

describe("mapDetailToDTO: the agent", () => {
  const agentOf = (advertiser: object | undefined) => detailOf(detailWith({ advertiser })).agent

  it.each([
    ["there is no advertiser", undefined],
    ["the advertiser has no contacts", { name: "Harbour Realty" }],
    ["the list of contacts is empty", { name: "Harbour Realty", contacts: [] }],
    ["the first contact has no name", { name: "Harbour Realty", contacts: [{ photoUrl: "https://img.example.com/x.jpg" }, { name: "Second" }] }],
  ])("gives no agent when %s", (_label, advertiser) => {
    expect(agentOf(advertiser)).toBeNull()
  })

  it("takes the first contact, and the name of the advertiser as the agency", () => {
    expect(agentOf({ name: "Harbour Realty", contacts: [{ name: "First" }, { name: "Second" }] })).toEqual({
      name: "First",
      agencyName: "Harbour Realty",
      phone: null,
      email: null,
      photoUrl: null,
    })
  })

  it("gives no agency when the advertiser has no name", () => {
    expect(agentOf({ contacts: [{ name: "First" }] })?.agencyName).toBeNull()
  })

  it("does not let an unsafe photo through", () => {
    expect(agentOf({ name: "Agency", contacts: [{ name: "First", photoUrl: "javascript:alert(1)" }] })?.photoUrl).toBeNull()
  })
})

describe("the shape of what Domain gives and what the mock data gives", () => {
  const keys = (value: object) => Object.keys(value).sort()

  it("is the same for a summary", () => {
    expect(keys(searchOf(FULL_SEARCH))).toEqual(keys(toSummary(mock1)))
  })

  it("is the same for the details", () => {
    expect(keys(detailOf(FULL_DETAIL))).toEqual(keys(mock1))
  })

  it("is the same for an open house", () => {
    const domainOpenHouse = detailOf(FULL_DETAIL).openHouses[0]
    const mockOpenHouse = mock1.openHouses[0]

    expect(domainOpenHouse && mockOpenHouse && keys(domainOpenHouse)).toEqual(mockOpenHouse && keys(mockOpenHouse))
  })

  it("is the same for an agent", () => {
    const domainAgent = detailOf(FULL_DETAIL).agent

    expect(domainAgent && mock1.agent && keys(domainAgent)).toEqual(mock1.agent && keys(mock1.agent))
  })
})

describe("mapDetailToDTO: a land size of 0", () => {
  it("keeps it, as a size and not as a missing one", () => {
    expect(detailOf(detailWith({ landAreaSqm: 0 })).landSizeSqm).toBe(0)
  })
})
