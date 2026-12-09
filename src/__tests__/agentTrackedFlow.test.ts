import { describe, it, expect, jest, beforeAll, afterAll, beforeEach, afterEach } from "@jest/globals"
import express, { type Express } from "express"
import cookieParser from "cookie-parser"
import jwt from "jsonwebtoken"
import request from "supertest"
import { errorHandler } from "../middleware/errorHandler.js"
import { AppError } from "../lib/AppError.js"
import { AUTH_COOKIE_NAME, AUTH_ERROR_NOT_AUTHENTICATED } from "../constants/auth.js"
import { PROPERTY_ERROR_NOT_FOUND, VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import { AGENT_ERROR_NO_PROFILE, AGENT_ERROR_TRACKED_NOT_FOUND } from "../constants/agentProperty.js"
import { ANALYTICS_BASIS, ANALYTICS_ERROR_PERIOD } from "../constants/agentAnalytics.js"
import type { PropertyDetailDTO } from "../types/property.js"
import type { PropertyRecordInput } from "../mappers/propertyRecordMapper.js"

// The real routes, login and role checks, validators, controllers, services, mappers and helpers of /api/agent/my-properties (add,
// list, remove) and /api/agent/my-properties/:trackedId/analytics, from the request to the answer. Only the edges are fakes: the data
// source (a few listings), the lookup of the account, and the repositories, which are replaced by a small store in memory that keeps the
// rules of the database that matter here (a row of a watchlist belongs to one agent, a user saves a property once, the figures are
// the same for every agent who looks at the same property). The clock is fixed, so that the periods are always the same. The queries
// themselves are tested in the repository tests. The modules are loaded AFTER the fakes are registered (see
// savedProperty.service.test.ts for why).
//
// The fake repositories return MORE than the real ones do: the rows carry the e-mail and the name of a user, a note, and an internal
// remark. The privacy tests check that none of it can leave, whatever a query brings back.
const SECRET = "agent-flow-test-secret"
const NOW = new Date("2026-12-09T05:00:00.000Z")

// The accounts that log in. CAROL and DAN are agents with a profile, ERIN is an agent with no profile yet.
const CAROL = 11
const DAN = 12
const ERIN = 13
const FRANK = 14
const GINA = 15
const ACCOUNTS: Record<number, { user_id: number; role: string }> = {
  [CAROL]: { user_id: CAROL, role: "AGENT" },
  [DAN]: { user_id: DAN, role: "AGENT" },
  [ERIN]: { user_id: ERIN, role: "AGENT" },
  [FRANK]: { user_id: FRANK, role: "USER" },
  [GINA]: { user_id: GINA, role: "ADMIN" },
}
const AGENT_IDS: Record<number, number> = { [CAROL]: 1, [DAN]: 2 }

// Private details that are planted in the rows of the fake database
const PRIVATE_EMAIL = "private.person@example.com"
const PRIVATE_NAME = "Private Person"
const PRIVATE_NOTE = "my private note about the house"
const PRIVATE_REMARK = "internal remark that must not leave"

interface StoredProperty extends PropertyRecordInput {
  property_id: number
}
interface StoredTracked {
  tracked_id: number
  agent_id: number
  property_id: number
  created_at: Date
}
interface StoredSaved {
  saved_property_id: number
  user_id: number
  property_id: number
  saved_at: Date
  user: { email: string; name: string }
}
interface StoredOpenHouse {
  openhouse_id: number
  property_id: number
  external_id: string | null
  start_datetime: Date
  end_datetime: Date
  status: "SCHEDULED" | "CANCELLED"
  internal_remark: string
}
interface StoredEntry {
  user_openHouse_id: number
  user_id: number
  openhouse_id: number
  created_at: Date
  user: { email: string; name: string }
  note: { content: string }
}

// The data of the fake database. Reset before every test.
let properties: StoredProperty[]
let tracked: StoredTracked[]
let saved: StoredSaved[]
let openHouses: StoredOpenHouse[]
let entries: StoredEntry[]
let nextId: number

const mockGetById = jest.fn<(externalId: string) => Promise<PropertyDetailDTO | null>>()
const nextNumber = () => ++nextId

function upsertProperty(record: PropertyRecordInput): StoredProperty {
  const found = properties.find((item) => item.source === record.source && item.external_id === record.external_id)
  if (found) {
    Object.assign(found, record)
    return found
  }
  const created = { ...record, property_id: nextNumber() }
  properties.push(created)
  return created
}

const propertyOf = (propertyId: number) => properties.find((item) => item.property_id === propertyId) as StoredProperty
const propertyIdOfOpenHouse = (openHouseId: number) =>
  (openHouses.find((item) => item.openhouse_id === openHouseId) as StoredOpenHouse).property_id
const entriesOfProperty = (propertyId: number) =>
  entries.filter((entry) => propertyIdOfOpenHouse(entry.openhouse_id) === propertyId)
const inWindow = (at: Date, from: Date, to: Date) => at.getTime() >= from.getTime() && at.getTime() <= to.getTime()

// The rows of the watchlist as the list and the figures need them: with the stored snapshot, and with a person's details that no
// mapper may let through
const trackedRow = (item: StoredTracked) => ({
  ...item,
  property: propertyOf(item.property_id),
  agent: { email: PRIVATE_EMAIL, name: PRIVATE_NAME },
})

let app: Express
let originalSecret: string | undefined

beforeAll(async () => {
  originalSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = SECRET

  jest.doMock("../repositories/user.repository.js", () => ({
    userRepository: { findActiveById: (id: number) => Promise.resolve(ACCOUNTS[id] ?? null) },
  }))

  jest.doMock("../services/property.service.js", () => ({
    propertyService: {
      getById: async (externalId: string) => {
        const detail = await mockGetById(externalId)
        if (!detail) throw new AppError(PROPERTY_ERROR_NOT_FOUND, 404)
        return detail
      },
    },
  }))

  jest.doMock("../repositories/agentProperty.repository.js", () => ({
    agentPropertyRepository: {
      findAgentId: async (userId: number) => AGENT_IDS[userId] ?? null,
      trackForAgent: async (agentId: number, record: PropertyRecordInput) => {
        const property = upsertProperty(record)
        const existing = tracked.find((item) => item.agent_id === agentId && item.property_id === property.property_id)
        if (existing) return { created: false, tracked: existing }

        const row = { tracked_id: nextNumber(), agent_id: agentId, property_id: property.property_id, created_at: new Date() }
        tracked.push(row)
        return { created: true, tracked: row }
      },
    },
  }))

  jest.doMock("../repositories/trackedPropertyList.repository.js", () => ({
    trackedPropertyListRepository: {
      listForAgent: async (agentId: number, page: number, pageSize: number) => {
        const own = tracked
          .filter((item) => item.agent_id === agentId)
          .sort((a, b) => b.created_at.getTime() - a.created_at.getTime() || b.tracked_id - a.tracked_id)
        return { records: own.slice((page - 1) * pageSize, page * pageSize).map(trackedRow), total: own.length }
      },
    },
  }))

  jest.doMock("../repositories/trackedPropertyRemove.repository.js", () => ({
    trackedPropertyRemoveRepository: {
      deleteForAgent: async (agentId: number, trackedId: number) => {
        const before = tracked.length
        tracked = tracked.filter((item) => !(item.tracked_id === trackedId && item.agent_id === agentId))
        return before - tracked.length
      },
    },
  }))

  jest.doMock("../repositories/propertyInterest.repository.js", () => ({
    propertyInterestRepository: {
      saveCounts: async (propertyIds: number[]) =>
        new Map(propertyIds.map((id) => [id, saved.filter((item) => item.property_id === id).length] as const)),
      // Different users, however many open houses of the property each one added
      interestCounts: async (propertyIds: number[]) =>
        new Map(
          propertyIds.map((id) => [id, new Set(entriesOfProperty(id).map((entry) => entry.user_id)).size] as const),
        ),
      upcomingOpenHouses: async (propertyIds: number[], now: Date) =>
        openHouses
          .filter(
            (row) =>
              propertyIds.includes(row.property_id) &&
              row.status === "SCHEDULED" &&
              row.end_datetime.getTime() > now.getTime() &&
              row.external_id !== null,
          )
          .sort((a, b) => a.start_datetime.getTime() - b.start_datetime.getTime() || a.openhouse_id - b.openhouse_id),
    },
  }))

  jest.doMock("../repositories/agentAnalytics.repository.js", () => ({
    agentAnalyticsRepository: {
      findTracked: async (agentId: number, trackedId: number) => {
        const row = tracked.find((item) => item.tracked_id === trackedId && item.agent_id === agentId)
        return row ? trackedRow(row) : null
      },
      countSaves: async (propertyId: number, from: Date, to: Date) =>
        saved.filter((item) => item.property_id === propertyId && inWindow(item.saved_at, from, to)).length,
      countInterestedUsers: async (propertyId: number, from: Date, to: Date) =>
        new Set(
          entriesOfProperty(propertyId)
            .filter((entry) => inWindow(entry.created_at, from, to))
            .map((entry) => entry.user_id),
        ).size,
      upcomingOpenHouses: async (propertyId: number, now: Date) =>
        openHouses
          .filter(
            (row) =>
              row.property_id === propertyId &&
              row.status === "SCHEDULED" &&
              row.end_datetime.getTime() > now.getTime() &&
              row.external_id !== null,
          )
          .sort((a, b) => a.start_datetime.getTime() - b.start_datetime.getTime() || a.openhouse_id - b.openhouse_id),
      finishedOpenHouses: async (propertyId: number, from: Date, now: Date) =>
        openHouses
          .filter((row) => row.property_id === propertyId && inWindow(row.end_datetime, from, now) && row.external_id !== null)
          .sort((a, b) => b.start_datetime.getTime() - a.start_datetime.getTime() || b.openhouse_id - a.openhouse_id),
      entryCounts: async (openHouseIds: number[]) =>
        new Map(
          openHouseIds.map((id) => [id, entries.filter((entry) => entry.openhouse_id === id).length] as const),
        ),
      saveMoments: async (propertyId: number, from: Date, to: Date) =>
        saved.filter((item) => item.property_id === propertyId && inWindow(item.saved_at, from, to)).map((item) => item.saved_at),
      entryMoments: async (propertyId: number, from: Date, to: Date) =>
        entriesOfProperty(propertyId)
          .filter((entry) => inWindow(entry.created_at, from, to))
          .map((entry) => ({ userId: entry.user_id, at: entry.created_at })),
    },
  }))

  const add = await import("../routes/agentProperty.routes.js")
  const list = await import("../routes/agentPropertyList.routes.js")
  const remove = await import("../routes/agentPropertyRemove.routes.js")
  const analytics = await import("../routes/agentPropertyAnalytics.routes.js")

  app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use("/api/agent", add.default)
  app.use("/api/agent", list.default)
  app.use("/api/agent", remove.default)
  app.use("/api/agent", analytics.default)
  app.use(errorHandler)
})

afterAll(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalSecret
})

function listing(externalId: string): PropertyDetailDTO {
  return {
    externalId,
    source: "mock",
    address: `${externalId} Example Street, Brisbane`,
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
    thumbnailUrl: null,
    openHouses: [],
    landSizeSqm: 600,
    description: null,
    listingUrl: null,
    images: [],
    agent: null,
  }
}

beforeEach(() => {
  properties = []
  tracked = []
  saved = []
  openHouses = []
  entries = []
  nextId = 100

  const listings: Record<string, PropertyDetailDTO> = {
    "mock-1": listing("mock-1"),
    "mock-2": listing("mock-2"),
    "mock-3": listing("mock-3"),
  }
  mockGetById.mockReset()
  mockGetById.mockImplementation(async (externalId) => listings[externalId] ?? null)

  // Only the clock is fixed: the timers of the server and of the test stay real
  jest.useFakeTimers({
    now: NOW,
    doNotFake: [
      "nextTick",
      "setImmediate",
      "clearImmediate",
      "setInterval",
      "clearInterval",
      "setTimeout",
      "clearTimeout",
      "queueMicrotask",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "requestIdleCallback",
      "cancelIdleCallback",
      "performance",
      "hrtime",
    ],
  })
})

afterEach(() => {
  jest.useRealTimers()
})

// The token always says AGENT. The role that counts comes from the account lookup (ACCOUNTS), so the 403 tests for a USER and an
// ADMIN also prove that a token which claims AGENT is not trusted.
const as = (userId: number) => `${AUTH_COOKIE_NAME}=${jwt.sign({ sub: String(userId), role: "AGENT" }, SECRET)}`

const track = (userId: number, externalId: string) =>
  request(app).post("/api/agent/my-properties").set("Cookie", as(userId)).send({ externalId })
const watchlist = (userId: number, query = "") => request(app).get(`/api/agent/my-properties${query}`).set("Cookie", as(userId))
const untrack = (userId: number, id: number | string) =>
  request(app).delete(`/api/agent/my-properties/${id}`).set("Cookie", as(userId))
const analyticsOf = (userId: number, id: number | string, query = "") =>
  request(app).get(`/api/agent/my-properties/${id}/analytics${query}`).set("Cookie", as(userId))

// The id of a row that must exist. A missing row stops the test here, instead of sending id 0 and failing with an unrelated 400.
const trackedIdOf = (index = 0) => {
  const row = tracked[index]
  if (!row) throw new Error("No tracked row in the store: track a property first")
  return row.tracked_id
}
const propertyIdOfTracked = (index = 0) => {
  const row = tracked[index]
  if (!row) throw new Error("No tracked row in the store: track a property first")
  return row.property_id
}

// The figures of one property, planted straight in the store. The dates are chosen so that every period gets a different set:
//   saves    2026-12-01, 2026-10-15, 2026-07-01, 2026-01-10, 2025-06-01   (five users: 101 to 105)
//   open houses  A and B finished last month, C is still to come, D finished in February, E in March of last year
//   entries  user 101 added A and B, 102 added A, 103 added D, 104 added E, 105 added C (the dates are in the list below)
// The period of 3 months starts on 2026-09-09, 6 months on 2026-06-09, a year on 2025-12-09.
function plantActivity(externalId: string) {
  const propertyId = (properties.find((item) => item.external_id === externalId) as StoredProperty).property_id
  const at = (iso: string) => new Date(iso)
  const person = (n: number) => ({ email: `user${n}.${PRIVATE_EMAIL}`, name: `${PRIVATE_NAME} ${n}` })

  const savesAt = ["2026-12-01", "2026-10-15", "2026-07-01", "2026-01-10", "2025-06-01"]
  savesAt.forEach((day, index) => {
    saved.push({
      saved_property_id: nextNumber(),
      user_id: 101 + index,
      property_id: propertyId,
      saved_at: at(`${day}T03:00:00.000Z`),
      user: person(101 + index),
    })
  })

  const house = (key: string, start: string, status: StoredOpenHouse["status"] = "SCHEDULED") => {
    const row: StoredOpenHouse = {
      openhouse_id: nextNumber(),
      property_id: propertyId,
      external_id: `${externalId}-${key}`,
      start_datetime: at(`${start}T00:00:00.000Z`),
      end_datetime: at(`${start}T01:00:00.000Z`),
      status,
      internal_remark: PRIVATE_REMARK,
    }
    openHouses.push(row)
    return row
  }
  const A = house("A", "2026-11-20")
  const B = house("B", "2026-11-25")
  const C = house("C", "2026-12-15")
  const D = house("D", "2026-02-01")
  const E = house("E", "2025-03-01")

  const entry = (userId: number, openHouse: StoredOpenHouse, day: string) =>
    entries.push({
      user_openHouse_id: nextNumber(),
      user_id: userId,
      openhouse_id: openHouse.openhouse_id,
      created_at: at(`${day}T04:00:00.000Z`),
      user: person(userId),
      note: { content: PRIVATE_NOTE },
    })
  entry(101, A, "2026-11-20")
  entry(101, B, "2026-11-25")
  entry(102, A, "2026-08-01")
  entry(103, D, "2026-02-01")
  entry(104, E, "2025-03-01")
  entry(105, C, "2026-12-02")

  return propertyId
}

// Collects every key and every text of a JSON answer
function walk(value: unknown, keys: string[] = [], texts: string[] = []): { keys: string[]; texts: string[] } {
  if (typeof value === "string") texts.push(value)
  else if (Array.isArray(value)) value.forEach((item) => walk(item, keys, texts))
  else if (value !== null && typeof value === "object") {
    for (const [key, inner] of Object.entries(value)) {
      keys.push(key)
      walk(inner, keys, texts)
    }
  }
  return { keys, texts }
}

const sorted = (value: object) => Object.keys(value).sort()
const SUMMARY_KEYS = [
  "address",
  "bathrooms",
  "bedrooms",
  "carSpaces",
  "externalId",
  "latitude",
  "longitude",
  "openHouses",
  "postcode",
  "price",
  "displayPrice",
  "propertyType",
  "source",
  "state",
  "suburb",
  "thumbnailUrl",
].sort()
// Deliberately broad. A new field of an answer that matches it must be added to the allowed key lists on purpose, with a reason.
const PERSONAL_KEY = /user|email|name|note|content|remark|agent|password|token|phone/i

interface Route {
  name: string
  method: "get" | "post" | "delete"
  path: string
}
const ROUTES: Route[] = [
  { name: "add", method: "post", path: "/api/agent/my-properties" },
  { name: "list", method: "get", path: "/api/agent/my-properties" },
  { name: "remove", method: "delete", path: "/api/agent/my-properties/1" },
  { name: "analytics", method: "get", path: "/api/agent/my-properties/1/analytics" },
]

function send(route: Route, userId?: number) {
  const req = request(app)[route.method](route.path)
  if (userId !== undefined) req.set("Cookie", as(userId))
  return route.method === "post" ? req.send({ externalId: "mock-1" }) : req
}

describe.each(ROUTES)("agent routes: $name", (route) => {
  it("answers 401 without a login, and does nothing", async () => {
    const res = await send(route)

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ message: AUTH_ERROR_NOT_AUTHENTICATED })
    expect(mockGetById).not.toHaveBeenCalled()
    expect(tracked).toEqual([])
  })

  it.each([
    ["a USER account", FRANK],
    ["an ADMIN account", GINA],
  ])("answers 403 for %s, and does nothing", async (_label, userId) => {
    const res = await send(route, userId)

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ message: "Insufficient permissions." })
    expect(mockGetById).not.toHaveBeenCalled()
    expect(tracked).toEqual([])
  })

  it("answers 409 for an agent account that has no agent profile yet, and does nothing", async () => {
    const res = await send(route, ERIN)

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ message: AGENT_ERROR_NO_PROFILE })
    // The data source is not asked for an account that cannot track anything
    expect(mockGetById).not.toHaveBeenCalled()
    expect(tracked).toEqual([])
    expect(properties).toEqual([])
  })
})

describe("tracking a property", () => {
  it("tracks a property: 201, and it shows in the watchlist of the agent", async () => {
    const res = await track(CAROL, "mock-1")

    expect(res.status).toBe(201)
    expect(sorted(res.body)).toEqual(["trackedProperty"])
    expect(sorted(res.body.trackedProperty)).toEqual(["addedAt", "property", "trackedId"])
    expect(res.body.trackedProperty.property).toMatchObject({ externalId: "mock-1", source: "mock" })
    expect(res.body.trackedProperty.addedAt).toBe(NOW.toISOString())

    const list = await watchlist(CAROL)
    expect(list.body.total).toBe(1)
    expect(list.body.trackedProperties[0]).toMatchObject({
      trackedId: res.body.trackedProperty.trackedId,
      property: { externalId: "mock-1" },
    })
  })

  it("takes the listing from the data source, never from the client", async () => {
    const res = await request(app)
      .post("/api/agent/my-properties")
      .set("Cookie", as(CAROL))
      .send({ externalId: "mock-1", address: "A made-up address", price: 1, agentId: 2 })

    expect(res.status).toBe(201)
    expect(res.body.trackedProperty.property.address).toBe("mock-1 Example Street, Brisbane")
    expect(properties[0]?.address).toBe("mock-1 Example Street, Brisbane")
    expect(tracked[0]?.agent_id).toBe(AGENT_IDS[CAROL])
  })

  it("answers 200 and the same row when the property is tracked twice, and keeps one row", async () => {
    const first = await track(CAROL, "mock-1")
    const second = await track(CAROL, "mock-1")

    expect(first.status).toBe(201)
    expect(second.status).toBe(200)
    expect(second.body.trackedProperty.trackedId).toBe(first.body.trackedProperty.trackedId)
    expect(tracked).toHaveLength(1)
  })

  it("keeps one row when the same property is tracked by several requests at once", async () => {
    const results = await Promise.all([track(CAROL, "mock-1"), track(CAROL, "mock-1"), track(CAROL, "mock-1")])

    expect(results.map((res) => res.status).sort()).toEqual([200, 200, 201])
    expect(tracked).toHaveLength(1)
  })

  it("lets two agents track the same property, each with a row of their own and one property row between them", async () => {
    const carol = await track(CAROL, "mock-1")
    const dan = await track(DAN, "mock-1")

    expect(carol.status).toBe(201)
    expect(dan.status).toBe(201)
    expect(dan.body.trackedProperty.trackedId).not.toBe(carol.body.trackedProperty.trackedId)
    expect(properties).toHaveLength(1)
    expect(tracked.map((row) => row.agent_id).sort()).toEqual([1, 2])
  })

  it("answers 404 for a property that does not exist, and stores nothing", async () => {
    const res = await track(CAROL, "mock-404")

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ message: PROPERTY_ERROR_NOT_FOUND })
    expect(tracked).toEqual([])
    expect(properties).toEqual([])
  })

  it("answers 400 for a body without an id, and does not ask the data source", async () => {
    const res = await request(app).post("/api/agent/my-properties").set("Cookie", as(CAROL)).send({})

    expect(res.status).toBe(400)
    expect(res.body.message).toBe(VALIDATION_ERROR_MESSAGE)
    expect(Object.keys(res.body.errors)).toEqual(["externalId"])
    expect(mockGetById).not.toHaveBeenCalled()
  })

  it("answers 400 when there is no JSON body at all", async () => {
    const res = await request(app).post("/api/agent/my-properties").set("Cookie", as(CAROL))

    expect(res.status).toBe(400)
    expect(res.body.message).toBe(VALIDATION_ERROR_MESSAGE)
    expect(mockGetById).not.toHaveBeenCalled()
  })

  it("is only a row of the watchlist: nobody saved the property and no open house was added", async () => {
    await track(CAROL, "mock-1")

    expect(saved).toEqual([])
    expect(entries).toEqual([])
  })
})

describe("the watchlist", () => {
  it("lists the newest tracked property first, and pages the list", async () => {
    await track(CAROL, "mock-1")
    await track(CAROL, "mock-2")
    await track(CAROL, "mock-3")

    const first = await watchlist(CAROL, "?page=1&pageSize=2")
    const second = await watchlist(CAROL, "?page=2&pageSize=2")
    const beyond = await watchlist(CAROL, "?page=3&pageSize=2")
    const externalIds = (res: { body: { trackedProperties: { property: { externalId: string } }[] } }) =>
      res.body.trackedProperties.map((item) => item.property.externalId)

    expect(first.body).toMatchObject({ total: 3, page: 1, pageSize: 2 })
    expect(externalIds(first)).toEqual(["mock-3", "mock-2"])
    expect(externalIds(second)).toEqual(["mock-1"])
    expect(beyond.body).toMatchObject({ total: 3, trackedProperties: [] })
  })

  it("answers an empty list for an agent who tracks nothing", async () => {
    const res = await watchlist(CAROL)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ trackedProperties: [], total: 0, page: 1, pageSize: 20 })
  })

  it("lists only the properties of the logged-in agent", async () => {
    await track(CAROL, "mock-1")
    await track(DAN, "mock-2")

    const carol = await watchlist(CAROL)
    const dan = await watchlist(DAN)

    expect(carol.body.trackedProperties.map((item: { property: { externalId: string } }) => item.property.externalId)).toEqual(["mock-1"])
    expect(dan.body.trackedProperties.map((item: { property: { externalId: string } }) => item.property.externalId)).toEqual(["mock-2"])
  })

  it.each([["?page=0"], ["?pageSize=0"], ["?pageSize=51"], ["?page=abc"]])("answers 400 for %s", async (query) => {
    const res = await watchlist(CAROL, query)

    expect(res.status).toBe(400)
    expect(res.body.message).toBe(VALIDATION_ERROR_MESSAGE)
  })

  it("shows the figures of each property: users who saved it, different users who added an open house, and the open houses to come", async () => {
    await track(CAROL, "mock-1")
    plantActivity("mock-1")

    const res = await watchlist(CAROL)
    const [item] = res.body.trackedProperties

    expect(item.saveCount).toBe(5)
    // Six entries by five users: user 101 added two open houses and counts once
    expect(entries).toHaveLength(6)
    expect(item.openHouseInterestCount).toBe(5)
    expect(item.property.openHouses.map((house: { externalId: string }) => house.externalId)).toEqual(["mock-1-C"])
  })

  it("keeps the two figures apart: a user who only saved the property is not counted as interested in an open house", async () => {
    await track(CAROL, "mock-1")
    plantActivity("mock-1")
    saved.push({
      saved_property_id: nextNumber(),
      user_id: 106,
      property_id: propertyIdOfTracked(),
      saved_at: new Date("2026-12-02T03:00:00.000Z"),
      user: { email: `user106.${PRIVATE_EMAIL}`, name: `${PRIVATE_NAME} 106` },
    })

    const res = await watchlist(CAROL)
    const [item] = res.body.trackedProperties

    expect(item.saveCount).toBe(6)
    expect(item.openHouseInterestCount).toBe(5)
  })

  it("shows zero figures for a property nobody has saved or added", async () => {
    await track(CAROL, "mock-1")

    const [item] = (await watchlist(CAROL)).body.trackedProperties

    expect(item).toMatchObject({ saveCount: 0, openHouseInterestCount: 0 })
    expect(item.property.openHouses).toEqual([])
  })

  it("leaves a cancelled open house out of the open houses to come", async () => {
    await track(CAROL, "mock-1")
    const propertyId = plantActivity("mock-1")
    openHouses.push({
      openhouse_id: nextNumber(),
      property_id: propertyId,
      external_id: "mock-1-cancelled",
      start_datetime: new Date("2026-12-20T00:00:00.000Z"),
      end_datetime: new Date("2026-12-20T01:00:00.000Z"),
      status: "CANCELLED",
      internal_remark: PRIVATE_REMARK,
    })

    const [item] = (await watchlist(CAROL)).body.trackedProperties

    expect(item.property.openHouses.map((house: { externalId: string }) => house.externalId)).toEqual(["mock-1-C"])
  })

  it("shows the same figures to every agent who tracks the property", async () => {
    await track(CAROL, "mock-1")
    await track(DAN, "mock-1")
    plantActivity("mock-1")

    const carol = (await watchlist(CAROL)).body.trackedProperties[0]
    const dan = (await watchlist(DAN)).body.trackedProperties[0]

    expect(dan.saveCount).toBe(carol.saveCount)
    expect(dan.openHouseInterestCount).toBe(carol.openHouseInterestCount)
  })

  it("is read from the database: the data source is not asked", async () => {
    await track(CAROL, "mock-1")
    mockGetById.mockClear()

    await watchlist(CAROL)

    expect(mockGetById).not.toHaveBeenCalled()
  })
})

describe("removing a tracked property", () => {
  it("removes it: 204, gone from the watchlist, and a second removal is a 404", async () => {
    const { body } = await track(CAROL, "mock-1")

    const res = await untrack(CAROL, body.trackedProperty.trackedId)
    const again = await untrack(CAROL, body.trackedProperty.trackedId)

    expect(res.status).toBe(204)
    expect(res.body).toEqual({})
    expect((await watchlist(CAROL)).body.total).toBe(0)
    expect(again.status).toBe(404)
    expect(again.body).toEqual({ message: AGENT_ERROR_TRACKED_NOT_FOUND })
  })

  it("answers 404 when an agent removes the row of another agent, and leaves it where it is", async () => {
    const { body } = await track(CAROL, "mock-1")

    const res = await untrack(DAN, body.trackedProperty.trackedId)

    expect(res.status).toBe(404)
    expect(tracked).toHaveLength(1)
    expect((await watchlist(CAROL)).body.total).toBe(1)
  })

  it("answers the same 404 for an id that does not exist and for the id of another agent, so that ids cannot be probed", async () => {
    const { body } = await track(CAROL, "mock-1")

    const anotherAgents = await untrack(DAN, body.trackedProperty.trackedId)
    const nobodys = await untrack(DAN, 999999)

    expect(anotherAgents.status).toBe(nobodys.status)
    expect(anotherAgents.body).toEqual(nobodys.body)
  })

  it("removes only the row: the property, the saves and the added open houses stay, and so does the other agent's row", async () => {
    const carol = await track(CAROL, "mock-1")
    await track(DAN, "mock-1")
    plantActivity("mock-1")
    const before = { properties: properties.length, saved: saved.length, entries: entries.length, openHouses: openHouses.length }

    await untrack(CAROL, carol.body.trackedProperty.trackedId)

    expect({ properties: properties.length, saved: saved.length, entries: entries.length, openHouses: openHouses.length }).toEqual(before)
    const dan = (await watchlist(DAN)).body.trackedProperties
    expect(dan).toHaveLength(1)
    expect(dan[0].saveCount).toBe(5)
  })

  it.each([["0"], ["-1"], ["abc"], ["1.5"]])("answers 400 for the id %j", async (id) => {
    const res = await untrack(CAROL, id)

    expect(res.status).toBe(400)
    expect(res.body.message).toBe(VALIDATION_ERROR_MESSAGE)
  })

  it("can track the property again after it was removed (a new row)", async () => {
    const first = await track(CAROL, "mock-1")
    await untrack(CAROL, first.body.trackedProperty.trackedId)

    const again = await track(CAROL, "mock-1")

    expect(again.status).toBe(201)
    expect(again.body.trackedProperty.trackedId).not.toBe(first.body.trackedProperty.trackedId)
  })
})

const ids = (rows: { externalId: string }[]) => rows.map((row) => row.externalId)

// What each period must show for the figures planted above (see plantActivity). The all time figures are the same for every period.
const PERIODS = [
  { period: "3m", from: "2026-09-09T05:00:00.000Z", saves: 2, interest: 2, history: ["B", "A"], granularity: "week" },
  { period: "6m", from: "2026-06-09T05:00:00.000Z", saves: 3, interest: 3, history: ["B", "A"], granularity: "week" },
  { period: "1y", from: "2025-12-09T05:00:00.000Z", saves: 4, interest: 4, history: ["B", "A", "D"], granularity: "month" },
]

describe("analytics: the figures of a period", () => {
  beforeEach(async () => {
    await track(CAROL, "mock-1")
    plantActivity("mock-1")
  })

  it.each(PERIODS)("shows the figures of the last $period", async ({ period, from, saves, interest, history, granularity }) => {
    const res = await analyticsOf(CAROL, trackedIdOf(), `?period=${period}`)

    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      trackedId: trackedIdOf(),
      period,
      from,
      to: NOW.toISOString(),
      saves: { inPeriod: saves, allTime: 5 },
      openHouseInterest: { inPeriod: interest, allTime: 5 },
      property: { externalId: "mock-1" },
    })
    expect(ids(res.body.history)).toEqual(history.map((key) => `mock-1-${key}`))
    expect(res.body.trend.granularity).toBe(granularity)
  })

  it("counts a user once, however many open houses the user added (user 101 added two)", async () => {
    // Three entries in the last three months, by two users
    const res = await analyticsOf(CAROL, trackedIdOf(), "?period=3m")

    expect(entries.filter((entry) => entry.created_at.getTime() >= new Date("2026-09-09T05:00:00.000Z").getTime())).toHaveLength(3)
    expect(res.body.openHouseInterest.inPeriod).toBe(2)
  })

  it("keeps a save or an entry from before the period out of the period but in the all time figure", async () => {
    const year = await analyticsOf(CAROL, trackedIdOf(), "?period=1y")

    // The save of June 2025 and the entry of March 2025 are older than a year
    expect(year.body.saves).toEqual({ inPeriod: 4, allTime: 5 })
    expect(year.body.openHouseInterest).toEqual({ inPeriod: 4, allTime: 5 })
  })

  it("uses the last six months when no period is asked for", async () => {
    const withNone = await analyticsOf(CAROL, trackedIdOf())
    const explicit = await analyticsOf(CAROL, trackedIdOf(), "?period=6m")

    expect(withNone.status).toBe(200)
    expect(withNone.body).toEqual(explicit.body)
    expect(withNone.body.period).toBe("6m")
  })

  it.each(PERIODS)("shows the open houses to come and the ones that finished in $period, each with the users who added it", async ({ period, history }) => {
    const res = await analyticsOf(CAROL, trackedIdOf(), `?period=${period}`)
    const counts: Record<string, number> = { A: 2, B: 1, D: 1 }

    expect(res.body.upcoming).toEqual([
      {
        externalId: "mock-1-C",
        startDatetime: "2026-12-15T00:00:00.000Z",
        endDatetime: "2026-12-15T01:00:00.000Z",
        status: "SCHEDULED",
        interestCount: 1,
      },
    ])
    expect(res.body.history.map((house: { interestCount: number }) => house.interestCount)).toEqual(history.map((key) => counts[key]))
  })

  it("leaves a cancelled open house out of the open houses to come, and shows no open house that has no id at the data source", async () => {
    const propertyId = propertyIdOfTracked()
    openHouses.push(
      {
        openhouse_id: nextNumber(),
        property_id: propertyId,
        external_id: "mock-1-cancelled",
        start_datetime: new Date("2026-12-20T00:00:00.000Z"),
        end_datetime: new Date("2026-12-20T01:00:00.000Z"),
        status: "CANCELLED",
        internal_remark: PRIVATE_REMARK,
      },
      {
        openhouse_id: nextNumber(),
        property_id: propertyId,
        external_id: null,
        start_datetime: new Date("2026-12-21T00:00:00.000Z"),
        end_datetime: new Date("2026-12-21T01:00:00.000Z"),
        status: "SCHEDULED",
        internal_remark: PRIVATE_REMARK,
      },
    )

    const res = await analyticsOf(CAROL, trackedIdOf(), "?period=3m")

    expect(ids(res.body.upcoming)).toEqual(["mock-1-C"])
  })

  it("shows zeros, no open houses and a trend of empty buckets for a property nobody has saved or added", async () => {
    const quiet = await track(CAROL, "mock-2")

    const res = await analyticsOf(CAROL, quiet.body.trackedProperty.trackedId, "?period=3m")

    expect(res.status).toBe(200)
    expect(res.body.saves).toEqual({ inPeriod: 0, allTime: 0 })
    expect(res.body.openHouseInterest).toEqual({ inPeriod: 0, allTime: 0 })
    expect(res.body.upcoming).toEqual([])
    expect(res.body.history).toEqual([])
    expect(res.body.trend.buckets.length).toBeGreaterThan(0)
    expect(res.body.trend.buckets.every((bucket: { saves: number; openHouseInterest: number }) => bucket.saves === 0 && bucket.openHouseInterest === 0)).toBe(true)
  })

  it("is read from the database: the data source is not asked", async () => {
    mockGetById.mockClear()

    await analyticsOf(CAROL, trackedIdOf())

    expect(mockGetById).not.toHaveBeenCalled()
  })
})

describe("analytics: the trend of a period", () => {
  beforeEach(async () => {
    await track(CAROL, "mock-1")
    plantActivity("mock-1")
  })

  it.each(PERIODS)("adds up to the figures of $period: every save of the period is in exactly one bucket", async ({ period, saves, interest, granularity }) => {
    const res = await analyticsOf(CAROL, trackedIdOf(), `?period=${period}`)
    const buckets: { start: string; partial: boolean; saves: number; openHouseInterest: number }[] = res.body.trend.buckets

    expect(res.body.trend.granularity).toBe(granularity)
    expect(buckets.reduce((sum, bucket) => sum + bucket.saves, 0)).toBe(saves)
    // A user who added in two buckets counts in both, so the interest of the buckets can be more than the users but never less
    expect(buckets.reduce((sum, bucket) => sum + bucket.openHouseInterest, 0)).toBeGreaterThanOrEqual(interest)
    expect(Math.max(...buckets.map((bucket) => bucket.openHouseInterest))).toBeLessThanOrEqual(interest)
  })

  it.each(PERIODS)("has buckets in order, the last one still going on, in $period", async ({ period, from, granularity }) => {
    const res = await analyticsOf(CAROL, trackedIdOf(), `?period=${period}`)
    const buckets: { start: string; partial: boolean }[] = res.body.trend.buckets
    const starts = buckets.map((bucket) => new Date(bucket.start).getTime())

    expect([...starts].sort((a, b) => a - b)).toEqual(starts)
    expect(new Set(starts).size).toBe(starts.length)
    expect(starts[0]).toBeLessThanOrEqual(new Date(from).getTime())
    expect(starts[starts.length - 1]).toBeLessThanOrEqual(NOW.getTime())
    expect(buckets[buckets.length - 1]?.partial).toBe(true)
    // About 13 to 28 points for weeks and 12 to 13 for months, as the chart is drawn
    expect(buckets.length).toBeGreaterThanOrEqual(granularity === "week" ? 13 : 12)
    expect(buckets.length).toBeLessThanOrEqual(granularity === "week" ? 28 : 13)
  })
})

describe("analytics: asking for the wrong thing", () => {
  it.each([["2y"], ["3M"], ["12m"], ["week"], [""], ["6m,3m"]])("answers 400 for the period %j", async (period) => {
    const { body } = await track(CAROL, "mock-1")

    const res = await analyticsOf(CAROL, body.trackedProperty.trackedId, `?period=${encodeURIComponent(period)}`)

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ message: VALIDATION_ERROR_MESSAGE, errors: { period: [ANALYTICS_ERROR_PERIOD] } })
  })

  it.each([["0"], ["-1"], ["abc"], ["1.5"]])("answers 400 for the tracked id %j", async (id) => {
    const res = await analyticsOf(CAROL, id)

    expect(res.status).toBe(400)
    expect(res.body.message).toBe(VALIDATION_ERROR_MESSAGE)
    expect(Object.keys(res.body.errors)).toEqual(["trackedId"])
  })

  it("names both when the id and the period are wrong", async () => {
    const res = await analyticsOf(CAROL, "abc", "?period=2y")

    expect(res.status).toBe(400)
    expect(Object.keys(res.body.errors).sort()).toEqual(["period", "trackedId"])
  })
})

describe("analytics: whose figures an agent can see", () => {
  it("answers 404 for the row of another agent", async () => {
    const { body } = await track(CAROL, "mock-1")

    const res = await analyticsOf(DAN, body.trackedProperty.trackedId)

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ message: AGENT_ERROR_TRACKED_NOT_FOUND })
  })

  it("answers the same 404 for an id that does not exist and for the id of another agent, so that ids cannot be probed", async () => {
    const { body } = await track(CAROL, "mock-1")

    const anotherAgents = await analyticsOf(DAN, body.trackedProperty.trackedId, "?period=1y")
    const nobodys = await analyticsOf(DAN, 999999, "?period=1y")

    expect(anotherAgents.status).toBe(nobodys.status)
    expect(anotherAgents.body).toEqual(nobodys.body)
  })

  it("answers 404 for a row that was removed", async () => {
    const { body } = await track(CAROL, "mock-1")
    await untrack(CAROL, body.trackedProperty.trackedId)

    const res = await analyticsOf(CAROL, body.trackedProperty.trackedId)

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ message: AGENT_ERROR_TRACKED_NOT_FOUND })
  })

  it("shows the same figures to two agents who track the same property, each through the row of their own", async () => {
    const carol = await track(CAROL, "mock-1")
    const dan = await track(DAN, "mock-1")
    plantActivity("mock-1")

    const forCarol = await analyticsOf(CAROL, carol.body.trackedProperty.trackedId, "?period=1y")
    const forDan = await analyticsOf(DAN, dan.body.trackedProperty.trackedId, "?period=1y")

    expect(forCarol.status).toBe(200)
    expect({ ...forDan.body, trackedId: 0 }).toEqual({ ...forCarol.body, trackedId: 0 })
    expect(forDan.body.trackedId).toBe(dan.body.trackedProperty.trackedId)
  })

  it("counts only the records that still exist: a save that was deleted is no longer counted", async () => {
    await track(CAROL, "mock-1")
    plantActivity("mock-1")
    saved = saved.filter((item) => item.user_id !== 101)

    const res = await analyticsOf(CAROL, trackedIdOf(), "?period=3m")

    expect(res.body.saves).toEqual({ inPeriod: 1, allTime: 4 })
  })
})

describe("analytics: privacy", () => {
  beforeEach(async () => {
    await track(CAROL, "mock-1")
    plantActivity("mock-1")
  })

  it.each(PERIODS)("answers with the agreed fields and no others, in $period", async ({ period }) => {
    const res = await analyticsOf(CAROL, trackedIdOf(), `?period=${period}`)

    expect(res.status).toBe(200)
    expect(sorted(res.body)).toEqual(
      ["basis", "from", "history", "openHouseInterest", "period", "property", "saves", "to", "trackedId", "trend", "upcoming"].sort(),
    )
    expect(sorted(res.body.saves)).toEqual(["allTime", "inPeriod"])
    expect(sorted(res.body.openHouseInterest)).toEqual(["allTime", "inPeriod"])
    expect(sorted(res.body.property)).toEqual(SUMMARY_KEYS)
    expect(sorted(res.body.trend)).toEqual(["buckets", "granularity"])
    for (const bucket of res.body.trend.buckets) {
      expect(sorted(bucket)).toEqual(["openHouseInterest", "partial", "saves", "start"])
    }
    for (const house of [...res.body.upcoming, ...res.body.history]) {
      expect(sorted(house)).toEqual(["endDatetime", "externalId", "interestCount", "startDatetime", "status"])
    }
  })

  it.each(PERIODS)("lets nothing about a person leave, however much the queries bring back, in $period", async ({ period }) => {
    const res = await analyticsOf(CAROL, trackedIdOf(), `?period=${period}`)
    const { keys, texts } = walk(res.body)
    const everything = JSON.stringify(res.body)

    expect(keys.filter((key) => PERSONAL_KEY.test(key))).toEqual([])
    for (const secret of ["private.person", PRIVATE_NAME, PRIVATE_NOTE, PRIVATE_REMARK, "@example.com"]) {
      expect(everything).not.toContain(secret)
    }
    expect(texts.some((text) => text.includes("Private"))).toBe(false)
  })

  it("gives numbers only for the figures: no list of users, only how many", async () => {
    const res = await analyticsOf(CAROL, trackedIdOf(), "?period=1y")

    for (const figure of [res.body.saves, res.body.openHouseInterest]) {
      expect(typeof figure.inPeriod).toBe("number")
      expect(typeof figure.allTime).toBe("number")
    }
    for (const house of [...res.body.upcoming, ...res.body.history]) expect(typeof house.interestCount).toBe("number")
    for (const bucket of res.body.trend.buckets) {
      expect(typeof bucket.saves).toBe("number")
      expect(typeof bucket.openHouseInterest).toBe("number")
    }
  })

  it("says in the answer itself that it is the activity of the platform and not the demand of the market", async () => {
    const res = await analyticsOf(CAROL, trackedIdOf())

    expect(res.body.basis).toBe(ANALYTICS_BASIS)
    expect(res.body.basis).toContain("not total market demand")
  })

  it("lets nothing about a person leave the watchlist, and gives only the agreed fields", async () => {
    const res = await watchlist(CAROL)
    const { keys } = walk(res.body)

    expect(sorted(res.body)).toEqual(["page", "pageSize", "total", "trackedProperties"])
    expect(sorted(res.body.trackedProperties[0])).toEqual(["addedAt", "openHouseInterestCount", "property", "saveCount", "trackedId"])
    expect(sorted(res.body.trackedProperties[0].property)).toEqual(SUMMARY_KEYS)
    expect(keys.filter((key) => PERSONAL_KEY.test(key))).toEqual([])
    for (const secret of ["private.person", PRIVATE_NAME, PRIVATE_NOTE, PRIVATE_REMARK, "@example.com"]) {
      expect(JSON.stringify(res.body)).not.toContain(secret)
    }
  })

  it("lets nothing about a person leave when a property is tracked", async () => {
    const res = await track(DAN, "mock-1")
    const { keys } = walk(res.body)

    expect(sorted(res.body.trackedProperty.property)).toEqual(SUMMARY_KEYS)
    expect(keys.filter((key) => PERSONAL_KEY.test(key))).toEqual([])
    expect(JSON.stringify(res.body)).not.toContain("private.person")
  })

  it("tells nothing about other agents or users in an error: the answer is only a message", async () => {
    const another = await analyticsOf(DAN, trackedIdOf())
    const removed = await untrack(DAN, trackedIdOf())

    expect(sorted(another.body)).toEqual(["message"])
    expect(sorted(removed.body)).toEqual(["message"])
  })
})
