import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals"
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
} from "../constants/domainApi.js"
import type { PropertyDataProvider } from "../providers/propertyDataProvider.js"
import type { PropertySearchCriteria } from "../types/property.js"

// The data source is replaced with a fake `fetch`: what is checked is what is asked of the data source, and what the provider answers when the
// data source is wrong, slow or out of reach. The provider keeps its token in the module, so every test loads it anew (and the errors are
// compared by what they say, not by their class: a module that is loaded anew has a class of its own).
interface Call {
  url: string
  init: RequestInit | undefined
}

const mockFetch = jest.fn<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>()
const realFetch = globalThis.fetch
const calls: Call[] = []

const ENV_KEYS = ["DOMAIN_CLIENT_ID", "DOMAIN_CLIENT_SECRET", "DOMAIN_AUTH_URL", "DOMAIN_API_BASE_URL"] as const
const savedEnv = new Map<string, string | undefined>()

beforeEach(() => {
  calls.length = 0
  for (const key of ENV_KEYS) {
    savedEnv.set(key, process.env[key])
    delete process.env[key]
  }
  process.env.DOMAIN_CLIENT_ID = "client"
  process.env.DOMAIN_CLIENT_SECRET = "secret"
  globalThis.fetch = mockFetch as unknown as typeof fetch
  jest.resetModules()
})

afterEach(() => {
  globalThis.fetch = realFetch
  for (const key of ENV_KEYS) {
    const value = savedEnv.get(key)
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
const tokenAnswer = () => json({ access_token: "the-token", expires_in: 3600 })
const networkFailure = () => Object.assign(new TypeError("fetch failed"), { cause: new Error("getaddrinfo ENOTFOUND") })
const timeoutFailure = () => Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" })

interface Answers {
  token?: () => Response | Promise<Response>
  api?: (call: Call) => Response | Promise<Response>
}

// What the fake data source answers: the token to the address of the token, and the answer of the test to everything else
function domainSays(answers: Answers = {}) {
  mockFetch.mockImplementation(async (input, init) => {
    const call: Call = { url: String(input), init }
    calls.push(call)

    return call.url === DEFAULT_DOMAIN_AUTH_URL
      ? (answers.token ?? tokenAnswer)()
      : (answers.api ?? (() => json([])))(call)
  })
}

async function load(): Promise<PropertyDataProvider> {
  const loaded = await import("../providers/domainPropertyProvider.js")
  return loaded.domainPropertyProvider
}

const headersOf = (call: Call | undefined) => (call?.init?.headers ?? {}) as Record<string, string>
const appError = (statusCode: number, message: string) => expect.objectContaining({ name: "AppError", statusCode, message })

const CRITERIA: PropertySearchCriteria = { latitude: -27.47, longitude: 153.02, radiusMeters: 2000 }

const LISTING = (id: number) => ({
  type: "PropertyListing",
  listing: {
    id,
    propertyDetails: {
      propertyType: "House",
      bathrooms: 1,
      bedrooms: 2,
      suburb: "Toowong",
      state: "QLD",
      postcode: "4066",
      displayableAddress: `${id} Test Street, Toowong`,
    },
  },
})

const DETAIL = {
  id: 123,
  bedrooms: 3,
  bathrooms: 2,
  addressParts: { suburb: "Toowong", stateAbbreviation: "qld", postcode: "4066", displayAddress: "1 Test Street, Toowong" },
}

const BAD_TOKENS: unknown[] = [{ expires_in: 3600 }, { access_token: "x" }, { access_token: 5, expires_in: 3600 }, null]

describe("domainPropertyProvider: the token", () => {
  it("asks for a token with the credentials of the account", async () => {
    domainSays()
    const provider = await load()

    await provider.search(CRITERIA)

    const tokenCall = calls[0]
    expect(tokenCall?.url).toBe(DEFAULT_DOMAIN_AUTH_URL)
    expect(tokenCall?.init?.method).toBe("POST")
    expect(headersOf(tokenCall)["Authorization"]).toBe(`Basic ${Buffer.from("client:secret").toString("base64")}`)
    expect(tokenCall?.init?.body).toBe("grant_type=client_credentials&scope=api_listings_read")
  })

  it("asks once, and uses the token for the later requests", async () => {
    domainSays()
    const provider = await load()

    await provider.search(CRITERIA)
    await provider.search(CRITERIA)

    expect(calls.filter((call) => call.url === DEFAULT_DOMAIN_AUTH_URL)).toHaveLength(1)
    expect(calls).toHaveLength(3)
  })

  it.each([401, 500])("answers 502 when the data source refuses the token with %i", async (status) => {
    domainSays({ token: () => json({}, status) })
    const provider = await load()

    await expect(provider.search(CRITERIA)).rejects.toEqual(appError(502, DOMAIN_ERROR_AUTH_FAILED))
  })

  it("fails with a plain error, not an AppError, when the credentials are missing: the fault is in the server", async () => {
    delete process.env.DOMAIN_CLIENT_ID
    domainSays()
    const provider = await load()

    const error = await provider.search(CRITERIA).catch((err: unknown) => err)

    expect(error).toMatchObject({ message: "Missing required environment variable: DOMAIN_CLIENT_ID" })
    expect(error).not.toHaveProperty("statusCode")
    expect(calls).toHaveLength(0)
  })

  it.each(BAD_TOKENS)("answers 502 when the answer with the token is not one (%j)", async (body) => {
    domainSays({ token: () => json(body) })
    const provider = await load()

    await expect(provider.search(CRITERIA)).rejects.toEqual(appError(502, DOMAIN_ERROR_BAD_RESPONSE))
  })

  it("answers 502 when the answer with the token is not JSON", async () => {
    domainSays({ token: () => new Response("<html>oops</html>", { status: 200 }) })
    const provider = await load()

    await expect(provider.search(CRITERIA)).rejects.toEqual(appError(502, DOMAIN_ERROR_BAD_RESPONSE))
  })
})

describe("domainPropertyProvider: the requests", () => {
  it("sends the token and the content type to the address of the data source", async () => {
    domainSays()
    const provider = await load()

    await provider.search(CRITERIA)

    const call = calls[1]
    expect(call?.url.startsWith(DEFAULT_DOMAIN_API_BASE_URL)).toBe(true)
    expect(headersOf(call)["Authorization"]).toBe("Bearer the-token")
    expect(headersOf(call)["Content-Type"]).toBe("application/json")
  })

  it.each([
    [401, 502, DOMAIN_ERROR_AUTH_REJECTED],
    [429, 503, DOMAIN_ERROR_RATE_LIMITED],
    [500, 502, DOMAIN_ERROR_REQUEST_FAILED(500)],
    [503, 502, DOMAIN_ERROR_REQUEST_FAILED(503)],
  ] as const)("answers for the status %i of the data source with %i", async (status, answer, message) => {
    domainSays({ api: () => json({}, status) })
    const provider = await load()

    await expect(provider.search(CRITERIA)).rejects.toEqual(appError(answer, message))
  })

  it("answers 502 when the data source cannot be reached", async () => {
    domainSays({ api: () => Promise.reject(networkFailure()) })
    const provider = await load()

    await expect(provider.search(CRITERIA)).rejects.toEqual(appError(502, DOMAIN_ERROR_UNREACHABLE))
  })

  it("answers 502 when the data source cannot be reached for the token", async () => {
    domainSays({ token: () => Promise.reject(networkFailure()) })
    const provider = await load()

    await expect(provider.search(CRITERIA)).rejects.toEqual(appError(502, DOMAIN_ERROR_UNREACHABLE))
  })

  it("answers 504 when the data source does not answer in time", async () => {
    domainSays({ api: () => Promise.reject(timeoutFailure()) })
    const provider = await load()

    await expect(provider.search(CRITERIA)).rejects.toEqual(appError(504, DOMAIN_ERROR_TIMEOUT))
  })

  it("answers 504 when the data source does not answer in time for the token", async () => {
    domainSays({ token: () => Promise.reject(timeoutFailure()) })
    const provider = await load()

    await expect(provider.search(CRITERIA)).rejects.toEqual(appError(504, DOMAIN_ERROR_TIMEOUT))
  })

  it("answers 504 when the body of the answer is too slow", async () => {
    domainSays({
      api: () => ({ ok: true, status: 200, json: () => Promise.reject(timeoutFailure()) }) as unknown as Response,
    })
    const provider = await load()

    await expect(provider.search(CRITERIA)).rejects.toEqual(appError(504, DOMAIN_ERROR_TIMEOUT))
  })

  it("gives every request a signal that ends it, so that none of them can wait for ever", async () => {
    domainSays()
    const provider = await load()

    await provider.search(CRITERIA)

    expect(calls).toHaveLength(2)
    for (const call of calls) {
      expect(call.init?.signal).toBeDefined()
      expect(call.init?.signal?.aborted).toBe(false)
    }
  })

  it("answers 502 when the answer is not JSON", async () => {
    domainSays({ api: () => new Response("<html>oops</html>", { status: 200 }) })
    const provider = await load()

    await expect(provider.search(CRITERIA)).rejects.toEqual(appError(502, DOMAIN_ERROR_BAD_RESPONSE))
  })

  it("answers 502 when the answer to a search is not a list", async () => {
    domainSays({ api: () => json({ oops: true }) })
    const provider = await load()

    await expect(provider.search(CRITERIA)).rejects.toEqual(appError(502, DOMAIN_ERROR_BAD_RESPONSE))
  })
})

describe("domainPropertyProvider.getById", () => {
  it("answers null for a listing that the data source does not have: that is an answer, not a failure", async () => {
    domainSays({ api: () => json({ message: "not found" }, 404) })
    const provider = await load()

    await expect(provider.getById("123")).resolves.toBeNull()
  })

  it("asks for the listing by its id and maps it", async () => {
    domainSays({ api: () => json(DETAIL) })
    const provider = await load()

    const property = await provider.getById("123")

    expect(calls[1]?.url).toBe(`${DEFAULT_DOMAIN_API_BASE_URL}/listings/123`)
    expect(property).toMatchObject({ externalId: "123", source: "domain", suburb: "Toowong", state: "QLD", bedrooms: 3 })
  })
})

describe("domainPropertyProvider.search", () => {
  it("posts the criteria, and keeps the listings and not the projects", async () => {
    domainSays({
      api: () => json([LISTING(7), { type: "Project", listing: { id: 8 } }, { type: "PropertyListing" }]),
    })
    const provider = await load()

    const result = await provider.search(CRITERIA)

    const call = calls[1]
    const sent = JSON.parse(String(call?.init?.body))

    expect(result.map((property) => property.externalId)).toEqual(["7"])
    expect(call?.url).toBe(`${DEFAULT_DOMAIN_API_BASE_URL}/listings/residential/_search`)
    expect(call?.init?.method).toBe("POST")
    expect(sent.listingType).toBe("Sale")
    expect(sent.geoWindow.circle).toEqual({ center: { lat: -27.47, lon: 153.02 }, radiusInMeters: 2000 })
  })
})

describe("domainPropertyProvider.getById: an answer that cannot be read", () => {
  it("answers 502 when the answer for a listing is not JSON", async () => {
    domainSays({ api: () => new Response("<html>oops</html>", { status: 200 }) })
    const provider = await load()

    await expect(provider.getById("123")).rejects.toEqual(appError(502, DOMAIN_ERROR_BAD_RESPONSE))
  })
})

describe("domainPropertyProvider: the token expires", () => {
  const START = 1_800_000_000_000
  const EXPIRES_IN_SECONDS = 3600
  // The provider keeps the token for the time it is valid, less a safety buffer of a minute
  const LIFETIME_MS = EXPIRES_IN_SECONDS * 1000 - 60_000

  // One search at each moment (milliseconds after START); the data source gives token-1, token-2, ... in turn
  async function searchAt(moments: number[]) {
    let issued = 0
    domainSays({ token: () => json({ access_token: `token-${++issued}`, expires_in: EXPIRES_IN_SECONDS }) })
    const provider = await load()
    const now = jest.spyOn(Date, "now")

    try {
      for (const moment of moments) {
        now.mockReturnValue(START + moment)
        await provider.search(CRITERIA)
      }
    } finally {
      now.mockRestore()
    }
  }

  const tokenCalls = () => calls.filter((call) => call.url === DEFAULT_DOMAIN_AUTH_URL)
  const apiCalls = () => calls.filter((call) => call.url !== DEFAULT_DOMAIN_AUTH_URL)

  it("keeps the token until a minute before it expires", async () => {
    await searchAt([0, LIFETIME_MS - 1])

    expect(tokenCalls()).toHaveLength(1)
    expect(headersOf(apiCalls()[1])["Authorization"]).toBe("Bearer token-1")
  })

  it("asks for a new token when that minute has come", async () => {
    await searchAt([0, LIFETIME_MS])

    expect(tokenCalls()).toHaveLength(2)
  })

  it("uses the new token for the requests after that", async () => {
    await searchAt([0, LIFETIME_MS, LIFETIME_MS + 1])

    expect(apiCalls().map((call) => headersOf(call)["Authorization"])).toEqual([
      "Bearer token-1",
      "Bearer token-2",
      "Bearer token-2",
    ])
    expect(tokenCalls()).toHaveLength(2)
  })
})

const LISTING_WITH_PRICE = (id: number, displayPrice: string) => {
  const base = LISTING(id)
  return { ...base, listing: { ...base.listing, priceDetails: { displayPrice } } }
}

describe("domainPropertyProvider.search: the dates", () => {
  it("sends the start date and the end date as the times of the inspections", async () => {
    domainSays()
    const provider = await load()

    await provider.search({
      ...CRITERIA,
      startDate: new Date("2026-12-10T00:00:00.000Z"),
      endDate: new Date("2026-12-11T00:00:00.000Z"),
    })

    const sent = JSON.parse(String(calls[1]?.init?.body))
    expect(sent.inspectionFrom).toBe("2026-12-10T00:00:00.000Z")
    expect(sent.inspectionTo).toBe("2026-12-11T00:00:00.000Z")
  })

  it("sends no times when no date is asked for", async () => {
    domainSays()
    const provider = await load()

    await provider.search(CRITERIA)

    const sent = JSON.parse(String(calls[1]?.init?.body))
    expect(sent).not.toHaveProperty("inspectionFrom")
    expect(sent).not.toHaveProperty("inspectionTo")
  })
})

describe("domainPropertyProvider.search: auction only", () => {
  const answer = () =>
    json([
      LISTING_WITH_PRICE(1, "Auction"),
      LISTING_WITH_PRICE(2, "$650,000"),
      LISTING_WITH_PRICE(3, "AUCTION - Guide $900,000"),
      LISTING(4),
    ])

  it("keeps the auctions and drops the rest when only auctions are asked for", async () => {
    domainSays({ api: answer })
    const provider = await load()

    const result = await provider.search({ ...CRITERIA, auctionOnly: true })

    expect(result.map((property) => property.externalId)).toEqual(["1", "3"])
  })

  it.each([
    ["false", { auctionOnly: false }],
    ["not given", {}],
  ])("keeps every listing when auctionOnly is %s", async (_label, extra) => {
    domainSays({ api: answer })
    const provider = await load()

    const result = await provider.search({ ...CRITERIA, ...extra })

    expect(result.map((property) => property.externalId)).toEqual(["1", "2", "3", "4"])
  })
})

describe("domainPropertyProvider.search: the size of the page", () => {
  const sentBody = () => JSON.parse(String(calls[1]?.init?.body))

  it("asks for the largest page (100) when only auctions are asked for, so that the filter has as much as possible to pick from", async () => {
    domainSays()
    const provider = await load()

    await provider.search({ ...CRITERIA, auctionOnly: true })

    expect(sentBody().pageSize).toBe(100)
  })

  it.each([
    ["false", { auctionOnly: false }],
    ["not given", {}],
  ])("leaves the size of the page to Domain when auctionOnly is %s", async (_label, extra) => {
    domainSays()
    const provider = await load()

    await provider.search({ ...CRITERIA, ...extra })

    expect(sentBody()).not.toHaveProperty("pageSize")
  })
})
