import { describe, it, expect, beforeEach, afterEach, afterAll } from "@jest/globals"
import request from "supertest"
import { app } from "../app.js"
import { prisma } from "../lib/prisma.js"
import { JOB_SECRET_ENV, JOB_SECRET_HEADER } from "../constants/jobs.js"
import { SOURCE_MOCK } from "../constants/domain.js"
import { devSeedRepository } from "../repositories/devSeed.repository.js"
import { closeDatabase, resetDatabase } from "./support/database.js"

// The sync of the listings, through the real application and a real database. The data source is the one of the application, the
// mock listings (see support/setupEnv.ts): it has mock-1 to mock-5, so a listing with another id is one that the data source
// "no longer has". The demo data (devSeedRepository) gives the users, the saves, the open houses and the agents who follow listings.
const SECRET = "a-secret-that-is-long-enough"
const original = process.env[JOB_SECRET_ENV]
const DAY = 24 * 60 * 60 * 1000

beforeEach(async () => {
  await resetDatabase()
  process.env[JOB_SECRET_ENV] = SECRET
})

afterEach(() => {
  if (original === undefined) delete process.env[JOB_SECRET_ENV]
  else process.env[JOB_SECRET_ENV] = original
})

afterAll(async () => {
  await closeDatabase()
})

// The secret of the scheduler, another one, or none at all (null)
const sync = (secret: string | null = SECRET) => {
  const req = request(app).post("/api/internal/jobs/sync-listings")
  return (secret === null ? req : req.set(JOB_SECRET_HEADER, secret)).send()
}

const propertyOf = (externalId: string) =>
  prisma.property.findUniqueOrThrow({ where: { source_external_id: { source: SOURCE_MOCK, external_id: externalId } } })

const openHouseOf = (propertyId: number, externalId: string) =>
  prisma.openHouse.findUniqueOrThrow({ where: { property_id_external_id: { property_id: propertyId, external_id: externalId } } })

// A listing that the data source no longer has, which a user saved: with one open house to come and one that is over
async function saveGoneListing() {
  const alex = await prisma.user.findUniqueOrThrow({ where: { email: "alex.user@example.com" } })
  const gone = await prisma.property.create({
    data: {
      external_id: "mock-gone",
      source: SOURCE_MOCK,
      address: "9 Gone Street",
      suburb: "Brisbane",
      state: "QLD",
      postcode: "4000",
      bedrooms: 2,
      bathrooms: 1,
      property_type: "House",
      status: "ACTIVE",
    },
  })
  await prisma.savedProperty.create({ data: { user_id: alex.user_id, property_id: gone.property_id } })
  await prisma.openHouse.createMany({
    data: [
      { property_id: gone.property_id, external_id: "mock-gone-soon", start_datetime: new Date(Date.now() + 2 * DAY), end_datetime: new Date(Date.now() + 2 * DAY + 1800000) },
      { property_id: gone.property_id, external_id: "mock-gone-over", start_datetime: new Date(Date.now() - 5 * DAY), end_datetime: new Date(Date.now() - 5 * DAY + 1800000) },
    ],
  })

  return gone
}

describe("POST /api/internal/jobs/sync-listings", () => {
  it("is only for the scheduler: 404 without a secret on the server, 401 for a missing or a wrong one", async () => {
    delete process.env[JOB_SECRET_ENV]
    expect((await sync(SECRET)).status).toBe(404)

    process.env[JOB_SECRET_ENV] = SECRET
    expect((await sync(null)).status).toBe(401)
    expect((await sync("not-the-right-secret-at-all")).status).toBe(401)
  })

  it("answers with zeroes when nobody cares about a listing", async () => {
    const res = await sync()

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ checked: 0, refreshed: 0, removed: 0, openHousesCancelled: 0, failed: 0, stopped: false })
  })

  it("brings the snapshot, the open houses and the status of the listings that somebody cares about in step", async () => {
    await devSeedRepository.seed()
    await saveGoneListing()

    // mock-4 is followed by an agent and is saved by nobody: the agent is the only one who cares about it
    const mock4 = await propertyOf("mock-4")
    await prisma.note.deleteMany({ where: { property_id: mock4.property_id } })
    await prisma.userOpenHouse.deleteMany({ where: { openHouse: { property_id: mock4.property_id } } })
    await prisma.savedProperty.deleteMany({ where: { property_id: mock4.property_id } })

    // The stored copies are out of date: another address and price, a listing that was marked off the market and is back, an
    // open house that moved, and one that the data source does not list any more
    const mock1 = await propertyOf("mock-1")
    const fresh = await openHouseOf(mock1.property_id, "mock-1-1")
    await prisma.property.update({ where: { property_id: mock1.property_id }, data: { address: "Old address", price: 1, status: "OFF_MARKET" } })
    await prisma.property.update({ where: { property_id: mock4.property_id }, data: { address: "Old address of the agent's listing" } })
    await prisma.openHouse.update({
      where: { openhouse_id: fresh.openhouse_id },
      data: { start_datetime: new Date(fresh.start_datetime.getTime() + 3600000), end_datetime: new Date(fresh.end_datetime.getTime() + 3600000) },
    })
    await prisma.openHouse.create({
      data: {
        property_id: mock1.property_id,
        external_id: "mock-1-withdrawn",
        start_datetime: new Date(Date.now() + 4 * DAY),
        end_datetime: new Date(Date.now() + 4 * DAY + 1800000),
      },
    })

    // An open house that is over and that the data source does not list any more (they are dropped from the list once they are over): left as it is
    await prisma.openHouse.create({
      data: {
        property_id: mock1.property_id,
        external_id: "mock-1-over",
        start_datetime: new Date(Date.now() - 6 * DAY),
        end_datetime: new Date(Date.now() - 6 * DAY + 1800000),
      },
    })

    // Nobody cares about these: mock-3 is a listing of the data source that nobody saved, mock-6 is not one
    const mock3 = await propertyOf("mock-3")
    await prisma.property.update({ where: { property_id: mock3.property_id }, data: { address: "Old address that nobody needs" } })
    await prisma.property.create({
      data: { external_id: "mock-6", source: SOURCE_MOCK, address: "6 Unwatched Street", suburb: "Brisbane", state: "QLD", postcode: "4000", bedrooms: 1, bathrooms: 1, property_type: "Unit", status: "ACTIVE" },
    })

    const entriesBefore = await prisma.userOpenHouse.count()
    const notificationsBefore = await prisma.notification.count()

    const res = await sync()

    // mock-1, mock-2, mock-4 and mock-5 are there; mock-gone is not. Two open houses were cancelled: mock-1-withdrawn and mock-gone-soon
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ checked: 5, refreshed: 4, removed: 1, openHousesCancelled: 2, failed: 0, stopped: false })

    // The snapshot is what the data source says, and the listing is back
    const refreshed = await propertyOf("mock-1")
    expect(refreshed.address).not.toBe("Old address")
    expect(refreshed.price).not.toBe(1)
    expect(refreshed.status).toBe("ACTIVE")
    expect((await propertyOf("mock-4")).address).not.toBe("Old address of the agent's listing")

    // The open house that moved is where the data source has it; the one it does not list any more is cancelled
    const moved = await openHouseOf(mock1.property_id, "mock-1-1")
    expect(moved.start_datetime.getTime()).toBe(fresh.start_datetime.getTime())
    expect((await openHouseOf(mock1.property_id, "mock-1-withdrawn")).status).toBe("CANCELLED")
    expect((await openHouseOf(mock1.property_id, "mock-1-over")).status).toBe("SCHEDULED")
    expect((await openHouseOf(mock1.property_id, "mock-1-0")).status).toBe("SCHEDULED")

    // The listing that is gone stays, off the market, with its open house to come cancelled and the one that is over left alone
    const gone = await propertyOf("mock-gone")
    expect(gone.status).toBe("OFF_MARKET")
    expect((await openHouseOf(gone.property_id, "mock-gone-soon")).status).toBe("CANCELLED")
    expect((await openHouseOf(gone.property_id, "mock-gone-over")).status).toBe("SCHEDULED")

    // Nobody cares about these two, so they were not asked for: the one that the data source does not have is not marked
    expect((await propertyOf("mock-3")).address).toBe("Old address that nobody needs")
    expect((await propertyOf("mock-6")).status).toBe("ACTIVE")

    // What users added stays, and nobody is told about a cancellation
    expect(await prisma.userOpenHouse.count()).toBe(entriesBefore)
    expect(await prisma.notification.count()).toBe(notificationsBefore)
  })

  it("changes nothing the second time, and still sees that the listing is gone", async () => {
    await devSeedRepository.seed()
    await saveGoneListing()

    const first = await sync()
    const second = await sync()

    expect(first.body).toMatchObject({ checked: 5, removed: 1, openHousesCancelled: 1 })
    expect(second.body).toEqual({ checked: 5, refreshed: 4, removed: 1, openHousesCancelled: 0, failed: 0, stopped: false })
  })

  it("brings a listing back when the data source has it again", async () => {
    await devSeedRepository.seed()
    const mock2 = await propertyOf("mock-2")
    await prisma.property.update({ where: { property_id: mock2.property_id }, data: { status: "OFF_MARKET" } })

    await sync()

    expect((await propertyOf("mock-2")).status).toBe("ACTIVE")
  })

  it("never touches what the user added: the entry of My Open Houses, its status and its note", async () => {
    await devSeedRepository.seed()
    await saveGoneListing()
    const before = await prisma.userOpenHouse.findMany({ orderBy: { user_openHouse_id: "asc" } })
    const notesBefore = await prisma.note.findMany({ orderBy: { note_id: "asc" } })

    await sync()

    expect(await prisma.userOpenHouse.findMany({ orderBy: { user_openHouse_id: "asc" } })).toEqual(before)
    expect(await prisma.note.findMany({ orderBy: { note_id: "asc" } })).toEqual(notesBefore)
  })
})
