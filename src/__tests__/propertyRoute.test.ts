import { describe, it, expect, jest, beforeAll, afterAll, beforeEach, afterEach } from "@jest/globals"
import express, { type Express } from "express"
import cookieParser from "cookie-parser"
import jwt from "jsonwebtoken"
import request from "supertest"
import { errorHandler } from "../middleware/errorHandler.js"
import { AUTH_COOKIE_NAME, AUTH_ERROR_NOT_AUTHENTICATED } from "../constants/auth.js"
import {
  PROPERTY_DATA_SOURCE_ENV,
  PROPERTY_ERROR_INVALID_ID,
  PROPERTY_ERROR_NOT_FOUND,
  SEARCH_ERROR_LATITUDE,
  VALIDATION_ERROR_MESSAGE,
} from "../constants/property.js"
import { ERROR_BODY_FIELD, ERROR_BODY_NOT_OBJECT } from "../constants/errors.js"
import { mockProperties } from "../mock-data/propertyMockData.js"
import type { PropertyDetailDTO } from "../types/property.js"
import { AppError } from "../lib/AppError.js"
import { ERROR_INTERNAL } from "../constants/errors.js"
import {
  DOMAIN_ERROR_BAD_RESPONSE,
  DOMAIN_ERROR_RATE_LIMITED,
  DOMAIN_ERROR_TIMEOUT,
  DOMAIN_ERROR_UNREACHABLE,
} from "../constants/domainApi.js"

// The real routes, controller, validators, service and mock data, all the way from the request to the answer. Only the login lookup
// and the recording of open houses (which need the database) are fakes. What is checked is what a caller of the API gets: the shape of
// the answer, which properties come back for which search, and what is refused. The modules are loaded AFTER the fakes are registered.
const SECRET = "property-route-test-secret"
const USER_ID = 7
const CENTRE = { latitude: -27.47, longitude: 153.02, radiusMeters: 10000 }

const mockFindActiveById = jest.fn<(id: number) => Promise<{ user_id: number; role: string } | null>>()
const mockRecord = jest.fn<(listing: unknown, openHouses: unknown) => Promise<unknown>>()
const mockFindAgentIds = jest.fn<(emails: string[]) => Promise<{ agent_id: number } | null>>()

let app: Express
let originalSecret: string | undefined
let originalSource: string | undefined

beforeAll(async () => {
  originalSecret = process.env.JWT_SECRET
  originalSource = process.env[PROPERTY_DATA_SOURCE_ENV]
  process.env.JWT_SECRET = SECRET
  delete process.env[PROPERTY_DATA_SOURCE_ENV]

  jest.doMock("../repositories/user.repository.js", () => ({
    userRepository: { findActiveById: (id: number) => mockFindActiveById(id) },
  }))
  jest.doMock("../services/openHouseNotification.service.js", () => ({
    openHouseNotificationService: {
      recordOpenHouses: (listing: unknown, openHouses: unknown) => mockRecord(listing, openHouses),
    },
  }))

  jest.doMock("../repositories/agentProfile.repository.js", () => ({
    agentProfileRepository: { findListedIdByContactEmail: (emails: string[]) => mockFindAgentIds(emails) },
  }))

  const { default: propertyRoutes } = await import("../routes/property.routes.js")

  app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use("/api/properties", propertyRoutes)
  app.use(errorHandler)
})

afterAll(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalSecret
  if (originalSource === undefined) delete process.env[PROPERTY_DATA_SOURCE_ENV]
  else process.env[PROPERTY_DATA_SOURCE_ENV] = originalSource
})

beforeEach(() => {
  mockFindActiveById.mockResolvedValue({ user_id: USER_ID, role: "USER" })
  mockRecord.mockResolvedValue(undefined)
  mockFindAgentIds.mockReset()
  mockFindAgentIds.mockResolvedValue(null)
})

const COOKIE = `${AUTH_COOKIE_NAME}=${jwt.sign({ sub: String(USER_ID), role: "USER" }, SECRET)}`

const search = (extra: Record<string, unknown> = {}) =>
  request(app).post("/api/properties/search").set("Cookie", COOKIE).send({ ...CENTRE, ...extra })
const detail = (id: string) => request(app).get(`/api/properties/${id}`).set("Cookie", COOKIE)
const idsOf = (res: { body: { properties: { externalId: string }[] } }) => res.body.properties.map((p) => p.externalId)

function mockOf(id: string): PropertyDetailDTO {
  const found = mockProperties.find((property) => property.externalId === id)
  if (!found) throw new Error(`no mock property ${id}`)
  return found
}
function firstOpenHouse(id: string) {
  const [first] = mockOf(id).openHouses
  if (!first) throw new Error(`no open house for ${id}`)
  return first
}
// What the property looks like after it has been sent as JSON (dates become text)
const asSent = (value: unknown) => JSON.parse(JSON.stringify(value))

const SUMMARY_KEYS = [
  "address",
  "bathrooms",
  "bedrooms",
  "carSpaces",
  "displayPrice",
  "externalId",
  "latitude",
  "longitude",
  "openHouses",
  "postcode",
  "price",
  "propertyType",
  "source",
  "state",
  "suburb",
  "thumbnailUrl",
]
const DETAIL_KEYS = [...SUMMARY_KEYS, "agent", "description", "images", "landSizeSqm", "listingUrl"].sort()
const OPEN_HOUSE_KEYS = ["endDatetime", "externalId", "startDatetime", "status"]
const ALL_IDS = ["mock-1", "mock-2", "mock-3", "mock-4", "mock-5"]

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
// A window that has the open house of mock-4 inside it, and no other open house
const AROUND_MOCK_4 = {
  startDate: new Date(firstOpenHouse("mock-4").startDatetime.getTime() - HOUR).toISOString(),
  endDate: new Date(firstOpenHouse("mock-4").endDatetime.getTime() + HOUR).toISOString(),
}

describe("POST /api/properties/search", () => {
  it("answers 401 without a login", async () => {
    const res = await request(app).post("/api/properties/search").send(CENTRE)

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ message: AUTH_ERROR_NOT_AUTHENTICATED })
  })

  it("answers 200 with the properties, and nothing else, in the order of the data", async () => {
    const res = await search()

    expect(res.status).toBe(200)
    expect(Object.keys(res.body)).toEqual(["properties"])
    expect(idsOf(res)).toEqual(ALL_IDS)
  })

  it("gives every property exactly the fields of a summary: nothing of the details leaks into a search", async () => {
    const res = await search()

    for (const property of res.body.properties) {
      expect(Object.keys(property).sort()).toEqual(SUMMARY_KEYS)
    }
  })

  it("gives the open houses with their dates as text", async () => {
    const res = await search()
    const first = res.body.properties[0].openHouses[0]

    expect(Object.keys(first).sort()).toEqual(OPEN_HOUSE_KEYS)
    expect(first.startDatetime).toBe(firstOpenHouse("mock-1").startDatetime.toISOString())
    expect(first.status).toBe("SCHEDULED")
  })

  it("gives the first image as the thumbnail, and null when there is no image", async () => {
    const res = await search()
    const byId = Object.fromEntries(res.body.properties.map((p: { externalId: string }) => [p.externalId, p]))

    expect(byId["mock-1"].thumbnailUrl).toBe(mockOf("mock-1").images[0])
    expect(byId["mock-3"].thumbnailUrl).toBeNull()
  })

  it("keeps only what is inside the radius", async () => {
    const mock1 = mockOf("mock-1")
    const res = await search({ latitude: mock1.latitude, longitude: mock1.longitude, radiusMeters: 100 })

    expect(idsOf(res)).toEqual(["mock-1"])
  })

  const FILTERS: [string, Record<string, unknown>, string[]][] = [
    ["a type, whatever its case", { propertyType: "apartment" }, ["mock-2", "mock-5"]],
    ["a highest price (a listing without a price stays)", { maxPrice: 500000 }, ["mock-2", "mock-3", "mock-5"]],
    ["a smallest number of bedrooms", { minBedrooms: 4 }, ["mock-3", "mock-4"]],
    ["a range of bedrooms", { minBedrooms: 2, maxBedrooms: 3 }, ["mock-1", "mock-2"]],
    ["auctionOnly true", { auctionOnly: true }, ["mock-3"]],
    ["auctionOnly false", { auctionOnly: false }, ALL_IDS],
    ["a window around the open house of mock-4", AROUND_MOCK_4, ["mock-4"]],
    ["a start date that is a year away", { startDate: new Date(Date.now() + 365 * DAY).toISOString() }, []],
    ["auctionOnly and a start date of yesterday (the auction has no open house)", { auctionOnly: true, startDate: new Date(Date.now() - DAY).toISOString() }, []],
  ]

  it.each(FILTERS)("answers the right properties for %s", async (_label, extra, expected) => {
    const res = await search(extra)

    expect(res.status).toBe(200)
    expect(idsOf(res)).toEqual(expected)
  })

  it("answers 400 with the field and the message when the search is wrong", async () => {
    const res = await search({ latitude: 100 })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ message: VALIDATION_ERROR_MESSAGE, errors: { latitude: [SEARCH_ERROR_LATITUDE] } })
  })

  it.each([
    ["text", () => request(app).post("/api/properties/search").set("Cookie", COOKIE).set("Content-Type", "text/plain").send("hello")],
    ["a list", () => request(app).post("/api/properties/search").set("Cookie", COOKIE).send([1])],
  ])("answers 400 naming the body when the body is %s and not a JSON object", async (_label, send) => {
    const res = await send()

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ message: VALIDATION_ERROR_MESSAGE, errors: { [ERROR_BODY_FIELD]: [ERROR_BODY_NOT_OBJECT] } })
  })

  it("does not record any open house: only reading one property does", async () => {
    await search()

    expect(mockRecord).not.toHaveBeenCalled()
  })
})

describe("GET /api/properties/:externalId", () => {
  it("answers 401 without a login", async () => {
    const res = await request(app).get("/api/properties/mock-1")

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ message: AUTH_ERROR_NOT_AUTHENTICATED })
  })

  it("answers 200 with the property, and nothing else, with every field of the details", async () => {
    const res = await detail("mock-1")

    expect(res.status).toBe(200)
    expect(Object.keys(res.body)).toEqual(["property"])
    expect(Object.keys(res.body.property).sort()).toEqual(DETAIL_KEYS)
    expect(res.body.property).toEqual(asSent({ ...mockOf("mock-1"), agent: { ...mockOf("mock-1").agent, agentId: null } }))
  })

  it("gives the details of the agent, with agentId null when nobody on the platform has the e-mail", async () => {
    const res = await detail("mock-1")

    expect(Object.keys(res.body.property.agent).sort()).toEqual(["agencyName", "agentId", "email", "name", "phone", "photoUrl"])
    expect(res.body.property.agent.agentId).toBeNull()
    expect(mockFindAgentIds).toHaveBeenCalledWith(["sarah@example.com"])
  })

  it("gives the id of the agent of the platform when the contact e-mail is the same", async () => {
    mockFindAgentIds.mockResolvedValue({ agent_id: 12 })

    const res = await detail("mock-1")

    expect(res.status).toBe(200)
    expect(res.body.property.agent.agentId).toBe(12)
  })

  it("does not look for an agent, and has no agent, for a property without one", async () => {
    await detail("mock-3")

    expect(mockFindAgentIds).not.toHaveBeenCalled()
  })

  it("gives an empty list of images and open houses, and no agent, for a property that has none", async () => {
    const res = await detail("mock-3")

    expect(res.body.property.images).toEqual([])
    expect(res.body.property.openHouses).toEqual([])
    expect(res.body.property.agent).toBeNull()
  })

  it("records the open houses of the property it reads, by source and external id", async () => {
    await detail("mock-1")

    expect(mockRecord).toHaveBeenCalledTimes(1)
    expect(mockRecord).toHaveBeenCalledWith({ source: "mock", externalId: "mock-1" }, mockOf("mock-1").openHouses)
  })

  it("answers 404 with its message, and records nothing, for a property that is not there", async () => {
    const res = await detail("mock-999")

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ message: PROPERTY_ERROR_NOT_FOUND })
    expect(mockRecord).not.toHaveBeenCalled()
  })

  it.each(["a%20b", "a.b", "x".repeat(65)])("answers 400 for the id %j, which cannot be an id", async (id) => {
    const res = await detail(id)

    expect(res.status).toBe(400)
    expect(res.body.message).toBe(VALIDATION_ERROR_MESSAGE)
    expect(res.body.errors.externalId).toContain(PROPERTY_ERROR_INVALID_ID)
  })
})

// The service is made to fail, as the data source does when it is wrong, slow or out of reach: what a caller gets is the status and the
// message of the failure, and for a failure that was not expected, a plain 500 that says nothing of it.
describe("the property routes when the data source fails", () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  const FAILURES: [string, string, number][] = [
    ["cannot be reached", DOMAIN_ERROR_UNREACHABLE, 502],
    ["is too slow", DOMAIN_ERROR_TIMEOUT, 504],
    ["is rate limited", DOMAIN_ERROR_RATE_LIMITED, 503],
    ["sends an answer that cannot be read", DOMAIN_ERROR_BAD_RESPONSE, 502],
  ]

  it.each(FAILURES)("search: answers the status and the message when the data source %s", async (_label, message, status) => {
    const { propertyService } = await import("../services/property.service.js")
    jest.spyOn(propertyService, "search").mockRejectedValue(new AppError(message, status))

    const res = await search()

    expect(res.status).toBe(status)
    expect(res.body).toEqual({ message })
  })

  it.each(FAILURES)("details: answers the status and the message when the data source %s", async (_label, message, status) => {
    const { propertyService } = await import("../services/property.service.js")
    jest.spyOn(propertyService, "getById").mockRejectedValue(new AppError(message, status))

    const res = await detail("mock-1")

    expect(res.status).toBe(status)
    expect(res.body).toEqual({ message })
  })

  it.each(["search", "getById"] as const)("%s: answers a plain 500 and tells nothing of a failure that was not expected", async (method) => {
    const { propertyService } = await import("../services/property.service.js")
    jest.spyOn(console, "error").mockImplementation(() => undefined)
    jest.spyOn(propertyService, method).mockRejectedValue(new Error("secret detail: connection string x"))

    const res = method === "search" ? await search() : await detail("mock-1")

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ message: ERROR_INTERNAL })
    expect(JSON.stringify(res.body)).not.toContain("secret")
  })
})
