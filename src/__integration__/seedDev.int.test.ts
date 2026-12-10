import { describe, it, expect, beforeEach, afterAll } from "@jest/globals"
import request from "supertest"
import { app } from "../app.js"
import { prisma } from "../lib/prisma.js"
import { AUTH_COOKIE_NAME, AUTH_ERROR_ACCOUNT_DISABLED } from "../constants/auth.js"
import { devSeedRepository } from "../repositories/devSeed.repository.js"
import { DEMO_PASSWORD, allDemoAccounts } from "../mock-data/devSeedData.js"
import { closeDatabase, resetDatabase } from "./support/database.js"

// The demo data for development, written to a real (test) database and read back through the real application: the accounts sign
// in, and every list of every role has what the data says. The listings are the mock listings, as in the journeys.
const get = (path: string, cookie?: string) => (cookie ? request(app).get(path).set("Cookie", cookie) : request(app).get(path))

function cookieOf(res: request.Response): string {
  const header = (res.headers["set-cookie"] ?? []) as string[]
  const cookie = header.find((item) => item.startsWith(`${AUTH_COOKIE_NAME}=`))
  expect(cookie).toBeDefined()
  return cookie!.split(";")[0]!
}

async function signIn(email: string): Promise<string> {
  const res = await request(app).post("/api/auth/login").send({ email, password: DEMO_PASSWORD })
  expect(res.status).toBe(200)
  return cookieOf(res)
}

// How many rows each table has: two runs of the seed must leave the same numbers
async function rowCounts() {
  return {
    users: await prisma.user.count(),
    agencies: await prisma.agency.count(),
    agentProfiles: await prisma.agentProfile.count(),
    serviceAreas: await prisma.agentServiceArea.count(),
    properties: await prisma.property.count(),
    openHouses: await prisma.openHouse.count(),
    savedProperties: await prisma.savedProperty.count(),
    userOpenHouses: await prisma.userOpenHouse.count(),
    notes: await prisma.note.count(),
    notifications: await prisma.notification.count(),
    tracked: await prisma.agentTrackedProperty.count(),
  }
}

beforeEach(async () => {
  await resetDatabase()
})

afterAll(async () => {
  await closeDatabase()
})

describe("the demo data for development", () => {
  it("can be written again and again: nothing is written twice", async () => {
    await devSeedRepository.seed()
    const first = await rowCounts()

    await devSeedRepository.seed()
    await devSeedRepository.seed()

    expect(await rowCounts()).toEqual(first)
    expect(first.users).toBe(allDemoAccounts().length)
    expect(first.properties).toBe(5)
  })

  it("lets every kind of account sign in with the demo password, and not a disabled one", async () => {
    await devSeedRepository.seed()

    for (const email of ["dana.admin@example.com", "alex.user@example.com", "sarah.agent@example.com"]) {
      const cookie = await signIn(email)
      expect((await get("/api/users/me", cookie)).body.user.email).toBe(email)
    }

    const disabled = await request(app).post("/api/auth/login").send({ email: "casey.user@example.com", password: DEMO_PASSWORD })
    expect(disabled.status).toBe(403)
    expect(disabled.body).toEqual({ message: AUTH_ERROR_ACCOUNT_DISABLED })
  })

  it("fills the lists of a user: saved, with notes; open houses of every group; notifications", async () => {
    await devSeedRepository.seed()
    const alex = await signIn("alex.user@example.com")

    const saved = await get("/api/saved-properties", alex)
    expect(saved.body.total).toBe(3)
    expect(saved.body.savedProperties.filter((item: { note: unknown }) => item.note !== null)).toHaveLength(2)

    const mine = await get("/api/my-open-houses", alex)
    expect(mine.body.counts.attended).toBe(1)
    expect(mine.body.counts.today + mine.body.counts.upcoming).toBe(2)
    expect(mine.body.counts.expired).toBe(0)

    const notifications = await get("/api/notifications", alex)
    expect(notifications.body.total).toBe(3)
    expect(notifications.body.unreadCount).toBe(2)

    // Sam has an open house that is over and was not attended
    const sam = await signIn("sam.user@example.com")
    expect((await get("/api/my-open-houses", sam)).body.counts.expired).toBe(1)

    // Jo has nothing: every empty state
    const jo = await signIn("jo.user@example.com")
    expect((await get("/api/saved-properties", jo)).body.total).toBe(0)
    expect((await get("/api/my-open-houses", jo)).body.counts).toEqual({ today: 0, upcoming: 0, attended: 0, expired: 0 })
    expect((await get("/api/notifications", jo)).body.total).toBe(0)
  })

  it("gives an agent two followed listings and figures that change with the period", async () => {
    await devSeedRepository.seed()
    const sarah = await signIn("sarah.agent@example.com")

    const list = await get("/api/agent/my-properties", sarah)
    expect(list.body.total).toBe(2)
    const first = list.body.trackedProperties.find((item: { property: { externalId: string } }) => item.property.externalId === "mock-1")
    const trackedId = first.trackedId as number

    // 12 of the buyers, Alex and Sam saved mock-1 over the last year; 75 days is the oldest save of the last 3 months
    const year = await get(`/api/agent/my-properties/${trackedId}/analytics?period=1y`, sarah)
    expect(year.body.saves).toEqual({ allTime: 14, inPeriod: 14 })
    expect(year.body.openHouseInterest).toEqual({ allTime: 8, inPeriod: 8 })

    const quarter = await get(`/api/agent/my-properties/${trackedId}/analytics?period=3m`, sarah)
    expect(quarter.body.saves).toEqual({ allTime: 14, inPeriod: 9 })
    expect(quarter.body.trend.buckets.length).toBeGreaterThan(1)

    // James follows another listing: the figures of Sarah do not reach him
    const james = await signIn("james.agent@example.com")
    expect((await get("/api/agent/my-properties", james)).body.total).toBe(1)
    expect((await get(`/api/agent/my-properties/${trackedId}/analytics`, james)).status).toBe(404)
  })

  it("shows the published agents of an area in the public directory, and not the one that is not published", async () => {
    await devSeedRepository.seed()

    const names = (await get("/api/agents?area=4000")).body.agents.map((item: { name: string }) => item.name)

    expect(names).toContain("Sarah Mitchell")
    expect(names).not.toContain("Pat Draft")
    expect(JSON.stringify(names)).not.toContain("@")
  })

  it("gives an admin more than one page of accounts, with the disabled one among them", async () => {
    await devSeedRepository.seed()
    const admin = await signIn("dana.admin@example.com")

    const accounts = await get("/api/admin/accounts?pageSize=50", admin)

    // The admin account is not listed: 4 users, 14 buyers and 4 agents
    expect(accounts.body.total).toBe(22)
    expect(accounts.body.accounts.find((item: { email: string }) => item.email === "casey.user@example.com").status).toBe("DISABLED")
    expect((await get("/api/admin/accounts?pageSize=10", admin)).body.accounts).toHaveLength(10)
  })

  it("brings an account that was changed by hand back, and moves the dates forward", async () => {
    await devSeedRepository.seed(new Date("2026-01-01T00:00:00Z"))
    await prisma.user.update({ where: { email: "alex.user@example.com" }, data: { status: "DISABLED", is_deleted: true, name: "Changed" } })

    await devSeedRepository.seed(new Date("2026-06-01T00:00:00Z"))

    const alex = await prisma.user.findUniqueOrThrow({ where: { email: "alex.user@example.com" } })
    expect(alex).toMatchObject({ status: "ACTIVE", is_deleted: false, name: "Alex Rivera" })
    const save = await prisma.savedProperty.findFirstOrThrow({ where: { user_id: alex.user_id, property: { external_id: "mock-1" } } })
    expect(save.saved_at.toISOString()).toBe("2026-05-12T00:00:00.000Z")
  })

  it("removes the demo accounts and what hangs on them, and nothing else", async () => {
    // A real person and a real agency, made before the demo data
    const signedUp = await request(app).post("/api/auth/register").send({ name: "Real Person", email: "real@example.com", password: "Password123!" })
    expect(signedUp.status).toBe(201)
    const real = cookieOf(signedUp)
    await request(app).post("/api/saved-properties").set("Cookie", real).send({ externalId: "mock-1" })
    await prisma.agency.create({ data: { name: "Real Realty" } })
    await devSeedRepository.seed()

    const removed = await devSeedRepository.reset()

    expect(removed).toEqual({ accounts: allDemoAccounts().length, agencies: 3 })
    expect(await prisma.user.count()).toBe(1)
    expect(await prisma.agency.count()).toBe(1)
    expect(await prisma.agentProfile.count()).toBe(0)
    expect(await prisma.notification.count()).toBe(0)
    expect(await prisma.note.count()).toBe(0)
    expect(await prisma.userOpenHouse.count()).toBe(0)
    expect(await prisma.agentTrackedProperty.count()).toBe(0)
    // The real person keeps the saved listing, and the listing stays for everyone
    expect((await get("/api/saved-properties", real)).body.total).toBe(1)
    expect(await prisma.property.count()).toBe(5)
  })
})
