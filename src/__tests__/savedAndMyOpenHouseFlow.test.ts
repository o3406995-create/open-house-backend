import { describe, it, expect, jest, beforeAll, afterAll, beforeEach } from "@jest/globals"
import express, { type Express } from "express"
import cookieParser from "cookie-parser"
import jwt from "jsonwebtoken"
import request from "supertest"
import { errorHandler } from "../middleware/errorHandler.js"
import { AppError } from "../lib/AppError.js"
import { AUTH_COOKIE_NAME } from "../constants/auth.js"
import { PROPERTY_ERROR_NOT_FOUND, VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import { SAVED_ERROR_NOT_FOUND } from "../constants/savedProperty.js"
import {
  MY_OPEN_HOUSE_ERROR_ENTRY_NOT_FOUND,
  MY_OPEN_HOUSE_ERROR_NOT_AVAILABLE,
  MY_OPEN_HOUSE_ERROR_NOT_FOUND,
  MY_OPEN_HOUSE_ERROR_NOT_STARTED,
} from "../constants/myOpenHouse.js"
import type { OpenHouseDTO, PropertyDetailDTO } from "../types/property.js"
import type { PropertyRecordInput } from "../mappers/propertyRecordMapper.js"
import type { OpenHouseRecordInput } from "../mappers/openHouseRecordMapper.js"

// The real routes, login and role checks, validators, controllers and services of /api/saved-properties and /api/my-open-houses,
// from the request to the answer. Only the edges are fakes: the data source (a few listings), the lookup of the user, and the two
// repositories, which are replaced by a small store in memory that keeps the rules of the database that matter here (one row per user
// and property, one row per user and open house, and a row is only found, changed or removed together with its owner). So what is
// tested is how the rules of saving, duplicates, ownership and attendance work together; the queries themselves are tested in the
// repository tests. The modules are loaded AFTER the fakes are registered (see savedProperty.service.test.ts for why).
const SECRET = "flow-test-secret"
const ALICE = 7
const BOB = 8
const HOUR = 60 * 60 * 1000

interface StoredProperty extends PropertyRecordInput {
  property_id: number
}
interface StoredOpenHouse extends OpenHouseRecordInput {
  openhouse_id: number
  property_id: number
}
interface StoredSaved {
  saved_property_id: number
  user_id: number
  property_id: number
  saved_at: Date
}
interface StoredEntry {
  user_openHouse_id: number
  user_id: number
  openhouse_id: number
  status: string
  created_at: Date
}

// The data of the fake database. Reset before every test.
let properties: StoredProperty[]
let openHouses: StoredOpenHouse[]
let saved: StoredSaved[]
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

function upsertOpenHouse(propertyId: number, record: OpenHouseRecordInput): StoredOpenHouse {
  const found = openHouses.find((item) => item.property_id === propertyId && item.external_id === record.external_id)
  if (found) {
    Object.assign(found, record)
    return found
  }
  const created = { ...record, property_id: propertyId, openhouse_id: nextNumber() }
  openHouses.push(created)
  return created
}

function entryWithHouse(entry: StoredEntry) {
  const openHouse = openHouses.find((item) => item.openhouse_id === entry.openhouse_id) as StoredOpenHouse
  const property = properties.find((item) => item.property_id === openHouse.property_id) as StoredProperty
  return { ...entry, note: null, openHouse: { ...openHouse, property } }
}

let app: Express
let originalSecret: string | undefined

beforeAll(async () => {
  originalSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = SECRET

  jest.doMock("../repositories/user.repository.js", () => ({
    userRepository: {
      findActiveById: (id: number) => Promise.resolve({ user_id: id, role: "USER" }),
    },
  }))

  jest.doMock("../services/property.service.js", () => ({
    propertyService: {
      getById: async (externalId: string) => {
        const detail = await mockGetById(externalId)
        if (!detail) throw new AppError(PROPERTY_ERROR_NOT_FOUND, 404)
        return detail
      },
      findById: (externalId: string) => mockGetById(externalId),
      getActiveSource: () => "mock",
    },
  }))

  jest.doMock("../repositories/savedProperty.repository.js", () => ({
    savedPropertyRepository: {
      saveForUser: async (user_id: number, record: PropertyRecordInput) => {
        const property = upsertProperty(record)
        const existing = saved.find((item) => item.user_id === user_id && item.property_id === property.property_id)
        if (existing) return { created: false, savedProperty: existing }

        const savedProperty = {
          saved_property_id: nextNumber(),
          user_id,
          property_id: property.property_id,
          saved_at: new Date(),
        }
        saved.push(savedProperty)
        return { created: true, savedProperty }
      },
      listForUser: async (user_id: number, page: number, pageSize: number) => {
        const own = saved
          .filter((item) => item.user_id === user_id)
          .sort((a, b) => b.saved_property_id - a.saved_property_id)
        const records = own.slice((page - 1) * pageSize, page * pageSize).map((item) => ({
          ...item,
          note: null,
          property: properties.find((property) => property.property_id === item.property_id),
        }))
        return { records, total: own.length }
      },
      deleteForUser: async (user_id: number, saved_property_id: number) => {
        const before = saved.length
        saved = saved.filter((item) => !(item.saved_property_id === saved_property_id && item.user_id === user_id))
        return before - saved.length
      },
    },
  }))

  jest.doMock("../repositories/myOpenHouse.repository.js", () => ({
    myOpenHouseRepository: {
      addForUser: async (user_id: number, propertyRecord: PropertyRecordInput, openHouseRecord: OpenHouseRecordInput) => {
        const property = upsertProperty(propertyRecord)
        const openHouse = upsertOpenHouse(property.property_id, openHouseRecord)
        const existing = entries.find((item) => item.user_id === user_id && item.openhouse_id === openHouse.openhouse_id)
        if (existing) return { created: false, userOpenHouse: existing }

        const userOpenHouse = {
          user_openHouse_id: nextNumber(),
          user_id,
          openhouse_id: openHouse.openhouse_id,
          status: "UPCOMING",
          created_at: new Date(),
        }
        entries.push(userOpenHouse)
        return { created: true, userOpenHouse }
      },
      listForUser: async (user_id: number) =>
        entries
          .filter((item) => item.user_id === user_id)
          .map(entryWithHouse)
          .sort((a, b) => a.openHouse.start_datetime.getTime() - b.openHouse.start_datetime.getTime()),
      findForUser: async (user_id: number, id: number) => {
        const found = entries.find((item) => item.user_openHouse_id === id && item.user_id === user_id)
        return found ? entryWithHouse(found) : null
      },
      markAttended: async (user_id: number, id: number) => {
        const found = entries.find(
          (item) => item.user_openHouse_id === id && item.user_id === user_id && item.status !== "ATTENDED",
        )
        if (!found) return 0
        found.status = "ATTENDED"
        return 1
      },
      deleteForUser: async (user_id: number, id: number) => {
        const before = entries.length
        entries = entries.filter((item) => !(item.user_openHouse_id === id && item.user_id === user_id))
        return before - entries.length
      },
    },
  }))

  const savedRoutes = await import("../routes/savedProperty.routes.js")
  const myOpenHouseRoutes = await import("../routes/myOpenHouse.routes.js")

  app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use("/api/saved-properties", savedRoutes.default)
  app.use("/api/my-open-houses", myOpenHouseRoutes.default)
  app.use(errorHandler)
})

afterAll(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalSecret
})

// Listings. The open houses are made from the real time, with margins of hours, so that they stay what they are for the length of a test.
let RUNNING: OpenHouseDTO
let TOMORROW: OpenHouseDTO
let FINISHED: OpenHouseDTO
let CANCELLED: OpenHouseDTO

function house(id: string, startHours: number, hours: number, status: OpenHouseDTO["status"] = "SCHEDULED"): OpenHouseDTO {
  const now = Date.now()
  return {
    externalId: id,
    startDatetime: new Date(now + startHours * HOUR),
    endDatetime: new Date(now + (startHours + hours) * HOUR),
    status,
  }
}

function listing(externalId: string, houses: OpenHouseDTO[]): PropertyDetailDTO {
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
    openHouses: houses,
    landSizeSqm: 600,
    description: null,
    listingUrl: null,
    images: [],
    agent: null,
  }
}

beforeEach(() => {
  properties = []
  openHouses = []
  saved = []
  entries = []
  nextId = 100

  RUNNING = house("mock-1-running", -1, 2)
  TOMORROW = house("mock-1-tomorrow", 24, 1)
  FINISHED = house("mock-1-finished", -5, 1)
  CANCELLED = house("mock-1-cancelled", 48, 1, "CANCELLED")

  const listings: Record<string, PropertyDetailDTO> = {
    "mock-1": listing("mock-1", [RUNNING, TOMORROW, FINISHED, CANCELLED]),
    "mock-2": listing("mock-2", [house("mock-2-1", 72, 1)]),
  }
  mockGetById.mockReset()
  mockGetById.mockImplementation(async (externalId) => listings[externalId] ?? null)
})

const as = (userId: number) => `${AUTH_COOKIE_NAME}=${jwt.sign({ sub: String(userId), role: "USER" }, SECRET)}`

const saveProperty = (userId: number, externalId: string) =>
  request(app).post("/api/saved-properties").set("Cookie", as(userId)).send({ externalId })
const listSaved = (userId: number, query = "") => request(app).get(`/api/saved-properties${query}`).set("Cookie", as(userId))
const removeSaved = (userId: number, id: number | string) =>
  request(app).delete(`/api/saved-properties/${id}`).set("Cookie", as(userId))

const addOpenHouse = (userId: number, propertyExternalId: string, openHouseExternalId: string) =>
  request(app).post("/api/my-open-houses").set("Cookie", as(userId)).send({ propertyExternalId, openHouseExternalId })
const listOpenHouses = (userId: number) => request(app).get("/api/my-open-houses").set("Cookie", as(userId))
const markAttended = (userId: number, id: number | string) =>
  request(app).patch(`/api/my-open-houses/${id}/attended`).set("Cookie", as(userId))
const removeOpenHouse = (userId: number, id: number | string) =>
  request(app).delete(`/api/my-open-houses/${id}`).set("Cookie", as(userId))

describe("saved properties: add, get and remove", () => {
  it("saves a property: 201, the property from the data source, and it shows in the list of the user", async () => {
    const res = await saveProperty(ALICE, "mock-1")

    expect(res.status).toBe(201)
    expect(res.body.savedProperty).toMatchObject({ property: { externalId: "mock-1", source: "mock" } })
    expect(typeof res.body.savedProperty.savedPropertyId).toBe("number")

    const list = await listSaved(ALICE)
    expect(list.status).toBe(200)
    expect(list.body).toMatchObject({ total: 1, page: 1, pageSize: 20 })
    expect(list.body.savedProperties).toHaveLength(1)
    expect(list.body.savedProperties[0]).toMatchObject({
      savedPropertyId: res.body.savedProperty.savedPropertyId,
      listingStatus: "AVAILABLE",
      property: { externalId: "mock-1" },
    })
  })

  it("takes the listing from the data source, never from the client", async () => {
    const res = await request(app)
      .post("/api/saved-properties")
      .set("Cookie", as(ALICE))
      .send({ externalId: "mock-1", address: "A made-up address", price: 1 })

    expect(res.status).toBe(201)
    expect(res.body.savedProperty.property.address).toBe("mock-1 Example Street, Brisbane")
    expect(res.body.savedProperty.property.price).toBe(650000)
    expect(properties).toHaveLength(1)
    expect(properties[0]?.address).toBe("mock-1 Example Street, Brisbane")
  })

  it("answers 404 for a property that does not exist, and stores nothing", async () => {
    const res = await saveProperty(ALICE, "mock-404")

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ message: PROPERTY_ERROR_NOT_FOUND })
    expect(saved).toEqual([])
    expect(properties).toEqual([])
  })

  it("answers 400 for a body without an id, and does not ask the data source", async () => {
    const res = await request(app).post("/api/saved-properties").set("Cookie", as(ALICE)).send({})

    expect(res.status).toBe(400)
    expect(res.body.message).toBe(VALIDATION_ERROR_MESSAGE)
    expect(Object.keys(res.body.errors)).toEqual(["externalId"])
    expect(mockGetById).not.toHaveBeenCalled()
    expect(saved).toEqual([])
  })

  it("lists the newest saved property first, and pages the list", async () => {
    await saveProperty(ALICE, "mock-1")
    await saveProperty(ALICE, "mock-2")

    const first = await listSaved(ALICE, "?page=1&pageSize=1")
    const second = await listSaved(ALICE, "?page=2&pageSize=1")
    const beyond = await listSaved(ALICE, "?page=3&pageSize=1")

    expect(first.body).toMatchObject({ total: 2, page: 1, pageSize: 1 })
    expect(first.body.savedProperties.map((item: { property: { externalId: string } }) => item.property.externalId)).toEqual(["mock-2"])
    expect(second.body.savedProperties.map((item: { property: { externalId: string } }) => item.property.externalId)).toEqual(["mock-1"])
    expect(beyond.body).toMatchObject({ total: 2, savedProperties: [] })
  })

  it("answers 400 for a page that is not valid, and an empty list for a user who saved nothing", async () => {
    expect((await listSaved(ALICE, "?page=0")).status).toBe(400)
    expect((await listSaved(ALICE, "?pageSize=51")).status).toBe(400)

    const empty = await listSaved(ALICE)
    expect(empty.status).toBe(200)
    expect(empty.body).toEqual({ savedProperties: [], total: 0, page: 1, pageSize: 20 })
  })

  it("removes a saved property: 204, and it is gone from the list", async () => {
    const { body } = await saveProperty(ALICE, "mock-1")

    const res = await removeSaved(ALICE, body.savedProperty.savedPropertyId)

    expect(res.status).toBe(204)
    expect(res.body).toEqual({})
    expect((await listSaved(ALICE)).body.total).toBe(0)
  })

  it("answers 404 when it is removed a second time", async () => {
    const { body } = await saveProperty(ALICE, "mock-1")
    await removeSaved(ALICE, body.savedProperty.savedPropertyId)

    const again = await removeSaved(ALICE, body.savedProperty.savedPropertyId)

    expect(again.status).toBe(404)
    expect(again.body).toEqual({ message: SAVED_ERROR_NOT_FOUND })
  })

  it.each([["0"], ["-1"], ["abc"], ["1.5"]])("answers 400 for the id %j", async (id) => {
    const res = await removeSaved(ALICE, id)

    expect(res.status).toBe(400)
    expect(res.body.message).toBe(VALIDATION_ERROR_MESSAGE)
  })

  it("can save a property again after it was removed (a new row)", async () => {
    const first = await saveProperty(ALICE, "mock-1")
    await removeSaved(ALICE, first.body.savedProperty.savedPropertyId)

    const again = await saveProperty(ALICE, "mock-1")

    expect(again.status).toBe(201)
    expect(again.body.savedProperty.savedPropertyId).not.toBe(first.body.savedProperty.savedPropertyId)
  })
})

describe("saved properties: duplicate prevention", () => {
  it("answers 200 and the same saved property when a property is saved twice, and keeps one row", async () => {
    const first = await saveProperty(ALICE, "mock-1")
    const second = await saveProperty(ALICE, "mock-1")

    expect(first.status).toBe(201)
    expect(second.status).toBe(200)
    expect(second.body.savedProperty.savedPropertyId).toBe(first.body.savedProperty.savedPropertyId)
    expect(saved).toHaveLength(1)
    expect((await listSaved(ALICE)).body.total).toBe(1)
  })

  it("keeps one row when the same property is saved by several requests at once", async () => {
    // The store answers in order, like the transactions of the database would
    const results = await Promise.all([saveProperty(ALICE, "mock-1"), saveProperty(ALICE, "mock-1"), saveProperty(ALICE, "mock-1")])

    expect(results.map((res) => res.status).sort()).toEqual([200, 200, 201])
    expect(saved).toHaveLength(1)
    expect(new Set(results.map((res) => res.body.savedProperty.savedPropertyId)).size).toBe(1)
  })

  it("keeps one property row in the store for the property that two users save", async () => {
    await saveProperty(ALICE, "mock-1")
    await saveProperty(BOB, "mock-1")

    expect(properties).toHaveLength(1)
    expect(saved).toHaveLength(2)
  })
})

describe("saved properties: ownership", () => {
  it("lets two users save the same property, each with a row of their own", async () => {
    const alice = await saveProperty(ALICE, "mock-1")
    const bob = await saveProperty(BOB, "mock-1")

    expect(alice.status).toBe(201)
    expect(bob.status).toBe(201)
    expect(bob.body.savedProperty.savedPropertyId).not.toBe(alice.body.savedProperty.savedPropertyId)
  })

  it("lists only the saved properties of the logged-in user", async () => {
    await saveProperty(ALICE, "mock-1")
    await saveProperty(BOB, "mock-2")

    const alice = await listSaved(ALICE)
    const bob = await listSaved(BOB)

    expect(alice.body.total).toBe(1)
    expect(alice.body.savedProperties[0].property.externalId).toBe("mock-1")
    expect(bob.body.total).toBe(1)
    expect(bob.body.savedProperties[0].property.externalId).toBe("mock-2")
  })

  it("answers 404 when a user removes the saved property of someone else, and leaves it where it is", async () => {
    const { body } = await saveProperty(ALICE, "mock-1")

    const res = await removeSaved(BOB, body.savedProperty.savedPropertyId)

    expect(res.status).toBe(404)
    expect(saved).toHaveLength(1)
    expect((await listSaved(ALICE)).body.total).toBe(1)
  })

  it("answers the same 404 for an id that does not exist and for the id of someone else, so that ids cannot be probed", async () => {
    const { body } = await saveProperty(ALICE, "mock-1")

    const someoneElses = await removeSaved(BOB, body.savedProperty.savedPropertyId)
    const nobodys = await removeSaved(BOB, 999999)

    expect(someoneElses.status).toBe(nobodys.status)
    expect(someoneElses.body).toEqual(nobodys.body)
  })

  it("keeps the property for the other user when one user removes it", async () => {
    const alice = await saveProperty(ALICE, "mock-1")
    await saveProperty(BOB, "mock-1")

    await removeSaved(ALICE, alice.body.savedProperty.savedPropertyId)

    expect((await listSaved(BOB)).body.total).toBe(1)
    expect(properties).toHaveLength(1)
  })
})

describe("my open houses: add, get and remove", () => {
  it("adds an open house: 201, with the open house and the property, and it shows in the list", async () => {
    const res = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)

    expect(res.status).toBe(201)
    expect(res.body.myOpenHouse).toMatchObject({
      status: "UPCOMING",
      openHouse: { externalId: RUNNING.externalId },
      property: { externalId: "mock-1" },
    })

    const list = await listOpenHouses(ALICE)
    expect(list.status).toBe(200)
    expect(list.body.timeZone).toBe("Australia/Brisbane")
    expect(list.body.counts).toEqual({ today: 1, upcoming: 0, attended: 0, expired: 0 })
    expect(list.body.myOpenHouses.today[0]).toMatchObject({
      myOpenHouseId: res.body.myOpenHouse.myOpenHouseId,
      attended: false,
      group: "today",
    })
  })

  it("puts an open house of a later day in the upcoming group", async () => {
    await addOpenHouse(ALICE, "mock-2", "mock-2-1")

    const list = await listOpenHouses(ALICE)

    expect(list.body.counts).toEqual({ today: 0, upcoming: 1, attended: 0, expired: 0 })
    expect(list.body.myOpenHouses.upcoming[0].openHouse.externalId).toBe("mock-2-1")
  })

  it("answers 404 for a property that does not exist, and for an open house that is not one of that property", async () => {
    const noProperty = await addOpenHouse(ALICE, "mock-404", "mock-1-running")
    const wrongHouse = await addOpenHouse(ALICE, "mock-1", "mock-2-1")

    expect(noProperty.status).toBe(404)
    expect(noProperty.body).toEqual({ message: PROPERTY_ERROR_NOT_FOUND })
    expect(wrongHouse.status).toBe(404)
    expect(wrongHouse.body).toEqual({ message: MY_OPEN_HOUSE_ERROR_NOT_FOUND })
    expect(entries).toEqual([])
  })

  it.each([
    ["finished", () => FINISHED],
    ["cancelled", () => CANCELLED],
  ])("answers 409 for an open house that is %s, and stores nothing", async (_label, which) => {
    const res = await addOpenHouse(ALICE, "mock-1", which().externalId)

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ message: MY_OPEN_HOUSE_ERROR_NOT_AVAILABLE })
    expect(entries).toEqual([])
    expect(openHouses).toEqual([])
  })

  it("answers 400 for a body that is not valid, and does not ask the data source", async () => {
    const res = await request(app).post("/api/my-open-houses").set("Cookie", as(ALICE)).send({ propertyExternalId: "mock-1" })

    expect(res.status).toBe(400)
    expect(res.body.message).toBe(VALIDATION_ERROR_MESSAGE)
    expect(Object.keys(res.body.errors)).toEqual(["openHouseExternalId"])
    expect(mockGetById).not.toHaveBeenCalled()
  })

  it("removes an entry: 204, gone from the list, and a second removal is a 404", async () => {
    const { body } = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)

    const res = await removeOpenHouse(ALICE, body.myOpenHouse.myOpenHouseId)
    const again = await removeOpenHouse(ALICE, body.myOpenHouse.myOpenHouseId)

    expect(res.status).toBe(204)
    expect((await listOpenHouses(ALICE)).body.counts).toEqual({ today: 0, upcoming: 0, attended: 0, expired: 0 })
    expect(again.status).toBe(404)
    expect(again.body).toEqual({ message: MY_OPEN_HOUSE_ERROR_ENTRY_NOT_FOUND })
  })

  it.each([["0"], ["-1"], ["abc"]])("answers 400 for the id %j", async (id) => {
    expect((await removeOpenHouse(ALICE, id)).status).toBe(400)
    expect((await markAttended(ALICE, id)).status).toBe(400)
  })
})

describe("my open houses: duplicate prevention", () => {
  it("answers 200 and the same entry when an open house is added twice, and keeps one row", async () => {
    const first = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)
    const second = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)

    expect(first.status).toBe(201)
    expect(second.status).toBe(200)
    expect(second.body.myOpenHouse.myOpenHouseId).toBe(first.body.myOpenHouse.myOpenHouseId)
    expect(entries).toHaveLength(1)
    expect((await listOpenHouses(ALICE)).body.counts.today).toBe(1)
  })

  it("keeps one row when the same open house is added by several requests at once", async () => {
    const results = await Promise.all([
      addOpenHouse(ALICE, "mock-1", RUNNING.externalId),
      addOpenHouse(ALICE, "mock-1", RUNNING.externalId),
      addOpenHouse(ALICE, "mock-1", RUNNING.externalId),
    ])

    expect(results.map((res) => res.status).sort()).toEqual([200, 200, 201])
    expect(entries).toHaveLength(1)
  })

  it("keeps an entry that was marked attended as attended when the open house is added again", async () => {
    const first = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)
    await markAttended(ALICE, first.body.myOpenHouse.myOpenHouseId)

    const again = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)

    expect(again.status).toBe(200)
    expect(again.body.myOpenHouse.status).toBe("ATTENDED")
    expect((await listOpenHouses(ALICE)).body.counts).toEqual({ today: 0, upcoming: 0, attended: 1, expired: 0 })
  })

  it("keeps one open house row in the store for the open house that two users add", async () => {
    await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)
    await addOpenHouse(BOB, "mock-1", RUNNING.externalId)

    expect(openHouses).toHaveLength(1)
    expect(properties).toHaveLength(1)
    expect(entries).toHaveLength(2)
  })
})

describe("my open houses: attendance", () => {
  it("starts as not attended", async () => {
    const { body } = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)

    expect(body.myOpenHouse.status).toBe("UPCOMING")
    expect(entries[0]?.status).toBe("UPCOMING")
  })

  it("marks an open house that has started as attended: 200, and it moves to the attended group", async () => {
    const { body } = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)

    const res = await markAttended(ALICE, body.myOpenHouse.myOpenHouseId)

    expect(res.status).toBe(200)
    expect(res.body.myOpenHouse).toMatchObject({
      myOpenHouseId: body.myOpenHouse.myOpenHouseId,
      attended: true,
      group: "attended",
    })
    const list = await listOpenHouses(ALICE)
    expect(list.body.counts).toEqual({ today: 0, upcoming: 0, attended: 1, expired: 0 })
    expect(list.body.myOpenHouses.attended[0]).toMatchObject({ attended: true })
  })

  it("is not an error to mark it a second time: 200, still attended, nothing else changes", async () => {
    const { body } = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)
    await markAttended(ALICE, body.myOpenHouse.myOpenHouseId)

    const again = await markAttended(ALICE, body.myOpenHouse.myOpenHouseId)

    expect(again.status).toBe(200)
    expect(again.body.myOpenHouse.attended).toBe(true)
    expect(entries).toHaveLength(1)
  })

  it("answers 409 for an open house that has not started, and it stays not attended", async () => {
    const { body } = await addOpenHouse(ALICE, "mock-1", TOMORROW.externalId)

    const res = await markAttended(ALICE, body.myOpenHouse.myOpenHouseId)

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ message: MY_OPEN_HOUSE_ERROR_NOT_STARTED })
    expect(entries[0]?.status).toBe("UPCOMING")
    expect((await listOpenHouses(ALICE)).body.counts).toEqual({ today: 0, upcoming: 1, attended: 0, expired: 0 })
  })

  it("answers 404 for an entry that does not exist", async () => {
    const res = await markAttended(ALICE, 999999)

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ message: MY_OPEN_HOUSE_ERROR_ENTRY_NOT_FOUND })
  })

  it("lets an attended entry be removed", async () => {
    const { body } = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)
    await markAttended(ALICE, body.myOpenHouse.myOpenHouseId)

    const res = await removeOpenHouse(ALICE, body.myOpenHouse.myOpenHouseId)

    expect(res.status).toBe(204)
    expect(entries).toEqual([])
  })
})

describe("my open houses: ownership", () => {
  it("lists only the open houses of the logged-in user", async () => {
    await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)
    await addOpenHouse(BOB, "mock-2", "mock-2-1")

    const alice = await listOpenHouses(ALICE)
    const bob = await listOpenHouses(BOB)

    expect(alice.body.counts).toEqual({ today: 1, upcoming: 0, attended: 0, expired: 0 })
    expect(bob.body.counts).toEqual({ today: 0, upcoming: 1, attended: 0, expired: 0 })
  })

  it("answers 404 when a user marks the entry of someone else as attended, and leaves it as it is", async () => {
    const { body } = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)

    const res = await markAttended(BOB, body.myOpenHouse.myOpenHouseId)

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ message: MY_OPEN_HOUSE_ERROR_ENTRY_NOT_FOUND })
    expect(entries[0]?.status).toBe("UPCOMING")
  })

  it("answers 404 when a user removes the entry of someone else, and leaves it where it is", async () => {
    const { body } = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)

    const res = await removeOpenHouse(BOB, body.myOpenHouse.myOpenHouseId)

    expect(res.status).toBe(404)
    expect(entries).toHaveLength(1)
    expect((await listOpenHouses(ALICE)).body.counts.today).toBe(1)
  })

  it("answers the same 404 for an id that does not exist and for the id of someone else, so that ids cannot be probed", async () => {
    const { body } = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)

    const someoneElses = await markAttended(BOB, body.myOpenHouse.myOpenHouseId)
    const nobodys = await markAttended(BOB, 999999)

    expect(someoneElses.status).toBe(nobodys.status)
    expect(someoneElses.body).toEqual(nobodys.body)
  })

  it("keeps the attendance of each user apart for the same open house", async () => {
    const alice = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)
    const bob = await addOpenHouse(BOB, "mock-1", RUNNING.externalId)

    await markAttended(ALICE, alice.body.myOpenHouse.myOpenHouseId)

    expect((await listOpenHouses(ALICE)).body.counts.attended).toBe(1)
    expect((await listOpenHouses(BOB)).body.counts).toEqual({ today: 1, upcoming: 0, attended: 0, expired: 0 })
    expect(bob.body.myOpenHouse.myOpenHouseId).not.toBe(alice.body.myOpenHouse.myOpenHouseId)
  })

  it("keeps the open house for the other user when one user removes it", async () => {
    const alice = await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)
    await addOpenHouse(BOB, "mock-1", RUNNING.externalId)

    await removeOpenHouse(ALICE, alice.body.myOpenHouse.myOpenHouseId)

    expect((await listOpenHouses(BOB)).body.counts.today).toBe(1)
    expect(openHouses).toHaveLength(1)
  })

  it("does not mix the two lists: a saved property is not an open house", async () => {
    await saveProperty(ALICE, "mock-1")

    expect((await listOpenHouses(ALICE)).body.counts).toEqual({ today: 0, upcoming: 0, attended: 0, expired: 0 })
    await addOpenHouse(ALICE, "mock-1", RUNNING.externalId)
    expect((await listSaved(ALICE)).body.total).toBe(1)
  })
})
