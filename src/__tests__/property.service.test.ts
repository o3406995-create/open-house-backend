import { describe, it, expect, jest, beforeAll, beforeEach, afterEach } from "@jest/globals"
import type { PropertyDetailDTO, PropertySearchCriteria, PropertySummaryDTO } from "../types/property.js"
import type { PropertySearchInput } from "../validators/property.validator.js"
import { PROPERTY_DATA_SOURCE_ENV } from "../constants/property.js"

// The two data sources are replaced with fakes that can be told apart, and the notification service with one that does nothing, so
// what is checked is which of them the service asks, and with what. The service is loaded AFTER the fakes are registered.
const mockSearch = jest.fn<(criteria: PropertySearchCriteria) => Promise<PropertySummaryDTO[]>>()
const domainSearch = jest.fn<(criteria: PropertySearchCriteria) => Promise<PropertySummaryDTO[]>>()
const mockGetById = jest.fn<(externalId: string) => Promise<PropertyDetailDTO | null>>()
const domainGetById = jest.fn<(externalId: string) => Promise<PropertyDetailDTO | null>>()
const mockFindAgentIds = jest.fn<(emails: string[]) => Promise<{ agent_id: number } | null>>()

let propertyService: typeof import("../services/property.service.js").propertyService
let savedSource: string | undefined

beforeAll(async () => {
  jest.doMock("../providers/mockPropertyProvider.js", () => ({
    mockPropertyProvider: {
      search: (criteria: PropertySearchCriteria) => mockSearch(criteria),
      getById: (externalId: string) => mockGetById(externalId),
    },
  }))
  jest.doMock("../providers/domainPropertyProvider.js", () => ({
    domainPropertyProvider: {
      search: (criteria: PropertySearchCriteria) => domainSearch(criteria),
      getById: (externalId: string) => domainGetById(externalId),
    },
  }))
  jest.doMock("../services/openHouseNotification.service.js", () => ({
    openHouseNotificationService: { recordOpenHouses: () => Promise.resolve(undefined) },
  }))

  jest.doMock("../repositories/agentProfile.repository.js", () => ({
    agentProfileRepository: { findListedIdByContactEmail: (emails: string[]) => mockFindAgentIds(emails) },
  }))

  const loaded = await import("../services/property.service.js")
  propertyService = loaded.propertyService
})

beforeEach(() => {
  savedSource = process.env[PROPERTY_DATA_SOURCE_ENV]
  delete process.env[PROPERTY_DATA_SOURCE_ENV]
  mockSearch.mockResolvedValue([])
  domainSearch.mockResolvedValue([])
  mockGetById.mockResolvedValue(null)
  domainGetById.mockResolvedValue(null)
  mockFindAgentIds.mockResolvedValue(null)
})

afterEach(() => {
  if (savedSource === undefined) delete process.env[PROPERTY_DATA_SOURCE_ENV]
  else process.env[PROPERTY_DATA_SOURCE_ENV] = savedSource
})

const setSource = (value: string | undefined) => {
  if (value === undefined) delete process.env[PROPERTY_DATA_SOURCE_ENV]
  else process.env[PROPERTY_DATA_SOURCE_ENV] = value
}

const REQUIRED = { latitude: -27.47, longitude: 153.02, radiusMeters: 2000 }
const input = (extra: Partial<PropertySearchInput> = {}): PropertySearchInput => ({ ...REQUIRED, ...extra })

const PROPERTY: PropertyDetailDTO = {
  externalId: "p-1",
  source: "mock",
  address: "1 Test Street, Brisbane",
  suburb: "Brisbane",
  state: "QLD",
  postcode: "4000",
  price: 650000,
  displayPrice: "$650,000",
  bedrooms: 3,
  bathrooms: 2,
  carSpaces: 1,
  propertyType: "House",
  latitude: -27.47,
  longitude: 153.02,
  thumbnailUrl: null,
  openHouses: [],
  landSizeSqm: null,
  description: null,
  listingUrl: null,
  images: [],
  agent: null,
}

describe("propertyService: which data source is asked", () => {
  it("asks the mock data source when the variable is not set", async () => {
    await propertyService.search(input())

    expect(mockSearch).toHaveBeenCalledTimes(1)
    expect(domainSearch).not.toHaveBeenCalled()
  })

  it("asks Domain when the variable is domain", async () => {
    setSource("domain")

    await propertyService.search(input())

    expect(domainSearch).toHaveBeenCalledTimes(1)
    expect(mockSearch).not.toHaveBeenCalled()
  })

  it.each(["Domain", "DOMAIN", "mock", "", " domain", "domain ", "true"])(
    "asks the mock data source when the variable is %j: only the exact word domain counts",
    async (value) => {
      setSource(value)

      await propertyService.search(input())

      expect(mockSearch).toHaveBeenCalledTimes(1)
      expect(domainSearch).not.toHaveBeenCalled()
    },
  )

  it("chooses again at every request, so a change of the variable is seen without a restart", async () => {
    setSource("domain")
    await propertyService.search(input())
    setSource(undefined)
    await propertyService.search(input())

    expect(domainSearch).toHaveBeenCalledTimes(1)
    expect(mockSearch).toHaveBeenCalledTimes(1)
  })

  it.each<[string | undefined, string]>([
    [undefined, "mock"],
    ["domain", "domain"],
    ["Domain", "mock"],
    ["anything else", "mock"],
  ])("says that the source is read from is %j -> %s", (value, expected) => {
    setSource(value)

    expect(propertyService.getActiveSource()).toBe(expected)
  })

  it.each(["getById", "findById"] as const)("%s asks the data source that is chosen", async (method) => {
    setSource("domain")
    domainGetById.mockResolvedValue(PROPERTY)

    const result = await propertyService[method]("p-1")

    expect(result).toBe(PROPERTY)
    expect(domainGetById).toHaveBeenCalledWith("p-1")
    expect(mockGetById).not.toHaveBeenCalled()
  })
})

// A value for each criterion that may be left out. Some are false or 0 on purpose: they are answers, and must not be dropped.
const OPTIONAL: [string, unknown][] = [
  ["startDate", new Date("2026-12-10T00:00:00.000Z")],
  ["endDate", new Date("2026-12-11T00:00:00.000Z")],
  ["minPrice", 0],
  ["maxPrice", 700000],
  ["minBedrooms", 0],
  ["maxBedrooms", 4],
  ["minBathrooms", 1],
  ["maxBathrooms", 3],
  ["propertyType", "House"],
  ["auctionOnly", false],
]

describe("propertyService.search: the criteria that go to the data source", () => {
  const sent = () => mockSearch.mock.calls[0]?.[0]

  it("sends the position and the radius, and nothing else, when nothing else is asked", async () => {
    await propertyService.search(input())

    // Strict: a criterion that is left out must be missing, not undefined
    expect(sent()).toStrictEqual(REQUIRED)
  })

  it.each(OPTIONAL)("sends %s when it is asked, and only that", async (key, value) => {
    await propertyService.search(input({ [key]: value } as Partial<PropertySearchInput>))

    expect(sent()).toStrictEqual({ ...REQUIRED, [key]: value })
  })

  it("sends every criterion when every one is asked, each under its own name", async () => {
    const all = {
      startDate: new Date("2026-12-10T00:00:00.000Z"),
      endDate: new Date("2026-12-11T00:00:00.000Z"),
      minPrice: 500000,
      maxPrice: 700000,
      minBedrooms: 2,
      maxBedrooms: 4,
      minBathrooms: 1,
      maxBathrooms: 3,
      propertyType: "House",
      auctionOnly: true,
    }

    await propertyService.search(input(all))

    expect(sent()).toStrictEqual({ ...REQUIRED, ...all })
  })

  it("answers what the data source answers, as it is", async () => {
    const answer: PropertySummaryDTO[] = []
    mockSearch.mockResolvedValue(answer)

    await expect(propertyService.search(input())).resolves.toBe(answer)
  })

  it("does not hide the failure of the data source", async () => {
    const failure = new Error("the data source is down")
    mockSearch.mockRejectedValue(failure)

    await expect(propertyService.search(input())).rejects.toBe(failure)
  })
})

describe("propertyService.getDetails: the agent profile of the listing agent", () => {
  const LISTING_AGENT = { name: "Sarah Mitchell", agencyName: "Harbour Realty", phone: null, email: "Sarah@Example.com ", photoUrl: null }
  const withAgent = (agent: PropertyDetailDTO["agent"]): PropertyDetailDTO => ({ ...PROPERTY, agent })

  it("adds the id of the agent whose contact e-mail is the e-mail of the listing agent", async () => {
    mockGetById.mockResolvedValue(withAgent(LISTING_AGENT))
    mockFindAgentIds.mockResolvedValue({ agent_id: 5 })

    const detail = await propertyService.getDetails("p-1")

    expect(detail.agent).toEqual({ ...LISTING_AGENT, agentId: 5 })
    expect(mockFindAgentIds).toHaveBeenCalledWith(["Sarah@Example.com", "sarah@example.com"])
  })

  it("asks once with a single e-mail when the e-mail is already in lower case", async () => {
    mockGetById.mockResolvedValue(withAgent({ ...LISTING_AGENT, email: "sarah@example.com" }))

    await propertyService.getDetails("p-1")

    expect(mockFindAgentIds).toHaveBeenCalledWith(["sarah@example.com"])
  })

  it("gives a null agentId when nobody on the platform has that e-mail", async () => {
    mockGetById.mockResolvedValue(withAgent(LISTING_AGENT))

    expect((await propertyService.getDetails("p-1")).agent?.agentId).toBeNull()
  })

  it.each([null, "", "   "])("does not look anything up, and gives a null agentId, for the e-mail %j", async (email) => {
    mockGetById.mockResolvedValue(withAgent({ ...LISTING_AGENT, email }))

    expect((await propertyService.getDetails("p-1")).agent?.agentId).toBeNull()
    expect(mockFindAgentIds).not.toHaveBeenCalled()
  })

  it("keeps a property without a listing agent as it is, without looking anything up", async () => {
    mockGetById.mockResolvedValue(PROPERTY)

    expect(await propertyService.getDetails("p-1")).toEqual(PROPERTY)
    expect(mockFindAgentIds).not.toHaveBeenCalled()
  })

  it("still gives the property, with a null agentId, when the lookup fails", async () => {
    mockGetById.mockResolvedValue(withAgent(LISTING_AGENT))
    mockFindAgentIds.mockRejectedValue(new Error("database down"))
    const logged = jest.spyOn(console, "error").mockImplementation(() => undefined)

    const detail = await propertyService.getDetails("p-1")

    expect(detail.agent).toEqual({ ...LISTING_AGENT, agentId: null })
    // The log names the listing and never carries the e-mail of the agent
    expect(JSON.stringify(logged.mock.calls)).toContain("p-1")
    expect(JSON.stringify(logged.mock.calls).toLowerCase()).not.toContain("sarah@example.com")
  })

  it("answers 404 for a property that is not there", async () => {
    await expect(propertyService.getDetails("nope")).rejects.toMatchObject({ statusCode: 404 })
  })
})
