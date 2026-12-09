import { describe, it, expect, beforeEach, afterAll } from "@jest/globals"
import request from "supertest"
import bcrypt from "bcrypt"
import { app } from "../app.js"
import { prisma } from "../lib/prisma.js"
import { AUTH_COOKIE_NAME, AUTH_ERROR_ACCOUNT_DISABLED, AUTH_ERROR_INVALID_CREDENTIALS, AUTH_ERROR_INVALID_SESSION } from "../constants/auth.js"
import { SOURCE_MOCK } from "../constants/domain.js"
import { PROPERTY_ERROR_NOT_FOUND } from "../constants/property.js"
import { SAVED_ERROR_NOT_FOUND } from "../constants/savedProperty.js"
import { NOTE_ERROR_ALREADY_EXISTS, NOTE_ERROR_NOT_FOUND, NOTE_ERROR_TARGET_NOT_FOUND } from "../constants/note.js"
import {
  MY_OPEN_HOUSE_ERROR_NOT_AVAILABLE,
  MY_OPEN_HOUSE_ERROR_NOT_FOUND,
  MY_OPEN_HOUSE_ERROR_NOT_STARTED,
} from "../constants/myOpenHouse.js"
import { AGENT_ERROR_NO_PROFILE, AGENT_ERROR_TRACKED_NOT_FOUND } from "../constants/agentProperty.js"
import { AGENT_ERROR_NOT_FOUND } from "../constants/agentDirectory.js"
import { ADMIN_ERROR_EMAIL_TAKEN } from "../constants/admin.js"
import { USER_ERROR_ADMIN_PROTECTED } from "../constants/user.js"
import { closeDatabase, resetDatabase } from "./support/database.js"

// The main journeys of the three roles, through the real application and a real database: the request goes through the routes, the
// login and role checks, the validators, the controllers, the services and the queries, and what is written is read back from the
// database. Only the data source of the listings is a fake, and it is the one of the application: MockPropertyProvider
// (PROPERTY_DATA_SOURCE=mock, see support/setupEnv.ts). Each test starts with empty tables (see beforeEach).
//
// The listings are the mock listings: mock-1 (3 bedrooms, two open houses to come: mock-1-0 and mock-1-1) and mock-2 (2 bedrooms,
// an open house that is over: mock-2-0). Their open houses are dated from now, so these tests do not depend on the day they run.
const PASSWORD = "Password123!"
const BRISBANE = { latitude: -27.4698, longitude: 153.0251, radiusMeters: 10000 }
const RIVERSIDE = { name: "Riverside Realty", suburb: "Brisbane", state: "QLD", postcode: "4000" }

const withCookie = (req: request.Test, cookie?: string) => (cookie ? req.set("Cookie", cookie) : req)
const get = (path: string, cookie?: string) => withCookie(request(app).get(path), cookie)
const post = (path: string, body: object, cookie?: string) => withCookie(request(app).post(path).send(body), cookie)
const put = (path: string, body: object, cookie?: string) => withCookie(request(app).put(path).send(body), cookie)
const patch = (path: string, cookie?: string) => withCookie(request(app).patch(path), cookie)
const del = (path: string, cookie?: string) => withCookie(request(app).delete(path), cookie)

function cookieOf(res: request.Response): string {
  const header = (res.headers["set-cookie"] ?? []) as string[]
  const cookie = header.find((item) => item.startsWith(`${AUTH_COOKIE_NAME}=`))
  expect(cookie).toBeDefined()
  return cookie!.split(";")[0]!
}

const person = (email: string, name = "Test Person") => ({ name, email, password: PASSWORD })

// Registers a USER and answers the cookie of the session
async function signUp(email: string, name?: string): Promise<string> {
  const res = await post("/api/auth/register", person(email, name))
  expect(res.status).toBe(201)
  return cookieOf(res)
}

const signIn = (email: string, password = PASSWORD) => post("/api/auth/login", { email, password })

// There is no way to become an ADMIN through the API, so the account is written to the database, with a real password hash
async function signInAsAdmin(): Promise<string> {
  await prisma.user.create({
    data: { name: "Admin", email: "admin@example.com", password_hash: await bcrypt.hash(PASSWORD, 4), role: "ADMIN" },
  })
  const res = await signIn("admin@example.com")
  expect(res.status).toBe(200)
  return cookieOf(res)
}

// An AGENT is only made by an admin: the agent, the profile and the agency (a new one, or the one of the same name that exists)
async function createAgent(admin: string, overrides: object = {}) {
  return post(
    "/api/admin/agents",
    { name: "Agent Smith", email: "agent@example.com", password: PASSWORD, licenseNumber: "LIC-100", agency: RIVERSIDE, ...overrides },
    admin,
  )
}

const idsOf = (res: request.Response) => ({ userId: res.body.user.user_id as number, agentId: res.body.agentProfile.agentId as number })

// An agent who is made and who has logged in
async function agentSession(admin: string, overrides: object = {}) {
  const created = await createAgent(admin, overrides)
  expect(created.status).toBe(201)
  const email = (overrides as { email?: string }).email ?? "agent@example.com"
  const login = await signIn(email)
  expect(login.status).toBe(200)
  return { ...idsOf(created), cookie: cookieOf(login) }
}

beforeEach(async () => {
  await resetDatabase()
})

afterAll(async () => {
  await closeDatabase()
})

describe("the journey of a USER", () => {
  it("registers, logs in, finds a listing, saves it, makes notes, plans an open house and leaves", async () => {
    // Register: a USER, with a cookie that works, and no password in the answer
    const registered = await post("/api/auth/register", person("alice@example.com", "Alice"))
    expect(registered.status).toBe(201)
    expect(registered.body.user).toMatchObject({ email: "alice@example.com", name: "Alice", role: "USER" })
    expect(registered.body.user).not.toHaveProperty("password_hash")
    expect((await get("/api/users/me", cookieOf(registered))).status).toBe(200)

    // Leave: the cookie is cleared
    const left = await post("/api/auth/logout", {}, cookieOf(registered))
    expect(left.status).toBe(200)
    expect(left.body).toEqual({ message: "Logged out" })
    expect(String(left.headers["set-cookie"])).toContain(`${AUTH_COOKIE_NAME}=;`)

    // Come back: a wrong password is refused, the right one logs in
    expect((await signIn("alice@example.com", "Wrong-password-1")).body).toEqual({ message: AUTH_ERROR_INVALID_CREDENTIALS })
    const login = await signIn("alice@example.com")
    expect(login.status).toBe(200)
    const alice = cookieOf(login)
    const me = await get("/api/users/me", alice)
    expect(me.body.user).toMatchObject({ email: "alice@example.com", role: "USER" })
    expect(me.body.user).not.toHaveProperty("password_hash")

    // Search around Brisbane: the mock listings, and a filter that leaves out the 2 bedroom one
    const found = await post("/api/properties/search", BRISBANE, alice)
    expect(found.status).toBe(200)
    const foundIds = found.body.properties.map((item: { externalId: string }) => item.externalId)
    expect(foundIds).toEqual(expect.arrayContaining(["mock-1", "mock-2"]))
    const big = await post("/api/properties/search", { ...BRISBANE, minBedrooms: 3 }, alice)
    const bigIds = big.body.properties.map((item: { externalId: string }) => item.externalId)
    expect(bigIds).toContain("mock-1")
    expect(bigIds).not.toContain("mock-2")

    // Read one listing, with its open houses; a listing that does not exist is a 404
    const detail = await get("/api/properties/mock-1", alice)
    expect(detail.status).toBe(200)
    expect(detail.body.property.externalId).toBe("mock-1")
    expect(detail.body.property.openHouses.map((item: { externalId: string }) => item.externalId)).toEqual(["mock-1-0", "mock-1-1"])
    const missing = await get("/api/properties/mock-999", alice)
    expect(missing.status).toBe(404)
    expect(missing.body).toEqual({ message: PROPERTY_ERROR_NOT_FOUND })

    // Save it: written in the database (the listing, as a snapshot, and the save), and saving it again is the same save
    const saved = await post("/api/saved-properties", { externalId: "mock-1" }, alice)
    expect(saved.status).toBe(201)
    const savedId = saved.body.savedProperty.savedPropertyId as number
    expect(saved.body.savedProperty.property.externalId).toBe("mock-1")
    const again = await post("/api/saved-properties", { externalId: "mock-1" }, alice)
    expect(again.status).toBe(200)
    expect(again.body.savedProperty.savedPropertyId).toBe(savedId)
    expect(await prisma.savedProperty.count()).toBe(1)
    expect(await prisma.property.findFirst({ where: { source: SOURCE_MOCK, external_id: "mock-1" } })).toMatchObject({
      address: "12 Example Street, Brisbane",
      suburb: "Brisbane",
    })

    // The list of the saved properties: the listing is read again from the data source, and it has no note yet
    const list = await get("/api/saved-properties", alice)
    expect(list.status).toBe(200)
    expect(list.body.total).toBe(1)
    expect(list.body.savedProperties[0]).toMatchObject({ savedPropertyId: savedId, listingStatus: "AVAILABLE", note: null })
    expect(list.body.savedProperties[0].property.externalId).toBe("mock-1")
    expect(list.body.savedProperties[0].property.openHouses).toHaveLength(2)

    // A note on the saved property: trimmed, shown in the list, changed, and only one per saved property
    const note = await post("/api/notes", { savedPropertyId: savedId, content: "  Check the roof  " }, alice)
    expect(note.status).toBe(201)
    expect(note.body.note).toMatchObject({ savedPropertyId: savedId, userOpenHouseId: null, content: "Check the roof" })
    const second = await post("/api/notes", { savedPropertyId: savedId, content: "Another note" }, alice)
    expect(second.status).toBe(409)
    expect(second.body).toEqual({ message: NOTE_ERROR_ALREADY_EXISTS })
    const changed = await put(`/api/notes/${note.body.note.noteId}`, { content: "The roof is fine" }, alice)
    expect(changed.status).toBe(200)
    expect(changed.body.note.content).toBe("The roof is fine")
    expect((await get("/api/saved-properties", alice)).body.savedProperties[0].note).toMatchObject({ content: "The roof is fine" })
    expect(await prisma.note.count()).toBe(1)

    // Plan an open house: added once, listed as one that is to come, and not attended before it has started
    const planned = await post("/api/my-open-houses", { propertyExternalId: "mock-1", openHouseExternalId: "mock-1-0" }, alice)
    expect(planned.status).toBe(201)
    const entryId = planned.body.myOpenHouse.myOpenHouseId as number
    expect(planned.body.myOpenHouse.openHouse.externalId).toBe("mock-1-0")
    const plannedAgain = await post("/api/my-open-houses", { propertyExternalId: "mock-1", openHouseExternalId: "mock-1-0" }, alice)
    expect(plannedAgain.status).toBe(200)
    expect(plannedAgain.body.myOpenHouse.myOpenHouseId).toBe(entryId)
    expect(await prisma.userOpenHouse.count()).toBe(1)
    const mine = await get("/api/my-open-houses?timeZone=Australia/Brisbane", alice)
    expect(mine.status).toBe(200)
    expect(mine.body.counts).toEqual({ today: 0, upcoming: 1, attended: 0, expired: 0 })
    expect(mine.body.myOpenHouses.upcoming[0]).toMatchObject({ myOpenHouseId: entryId, attended: false })
    const early = await patch(`/api/my-open-houses/${entryId}/attended`, alice)
    expect(early.status).toBe(409)
    expect(early.body).toEqual({ message: MY_OPEN_HOUSE_ERROR_NOT_STARTED })

    // A note on the open house too, then no news: nothing new was announced for the listing
    const entryNote = await post("/api/notes", { userOpenHouseId: entryId, content: "Bring the ID" }, alice)
    expect(entryNote.status).toBe(201)
    expect(entryNote.body.note).toMatchObject({ userOpenHouseId: entryId, savedPropertyId: null })
    const notifications = await get("/api/notifications", alice)
    expect(notifications.status).toBe(200)
    expect(notifications.body).toMatchObject({ notifications: [], total: 0, unreadCount: 0 })

    // Take the open house away: its note goes with it, the note of the saved property stays
    expect((await del(`/api/my-open-houses/${entryId}`, alice)).status).toBe(204)
    expect(await prisma.userOpenHouse.count()).toBe(0)
    expect(await prisma.note.count()).toBe(1)

    // Take the saved property away: its note goes with it, and the stored listing stays
    expect((await del(`/api/saved-properties/${savedId}`, alice)).status).toBe(204)
    expect((await get("/api/saved-properties", alice)).body.total).toBe(0)
    expect(await prisma.note.count()).toBe(0)
    expect(await prisma.property.count()).toBe(1)
  })

  it("keeps what one user saved, noted and planned away from every other user", async () => {
    const alice = await signUp("alice@example.com", "Alice")
    const bob = await signUp("bob@example.com", "Bob")
    const saved = await post("/api/saved-properties", { externalId: "mock-1" }, alice)
    const savedId = saved.body.savedProperty.savedPropertyId as number
    const note = await post("/api/notes", { savedPropertyId: savedId, content: "Alice's note" }, alice)
    const planned = await post("/api/my-open-houses", { propertyExternalId: "mock-1", openHouseExternalId: "mock-1-0" }, alice)
    const entryId = planned.body.myOpenHouse.myOpenHouseId as number

    // Bob sees none of it, and cannot change or remove any of it: the answers are the same as for something that does not exist
    expect((await get("/api/saved-properties", bob)).body.total).toBe(0)
    expect((await get("/api/my-open-houses", bob)).body.counts).toEqual({ today: 0, upcoming: 0, attended: 0, expired: 0 })
    const removeSaved = await del(`/api/saved-properties/${savedId}`, bob)
    expect(removeSaved.status).toBe(404)
    expect(removeSaved.body).toEqual({ message: SAVED_ERROR_NOT_FOUND })
    expect((await del(`/api/my-open-houses/${entryId}`, bob)).status).toBe(404)
    expect((await patch(`/api/my-open-houses/${entryId}/attended`, bob)).status).toBe(404)
    const noteOnSaved = await post("/api/notes", { savedPropertyId: savedId, content: "Bob's note" }, bob)
    expect(noteOnSaved.status).toBe(404)
    expect(noteOnSaved.body).toEqual({ message: NOTE_ERROR_TARGET_NOT_FOUND })
    const changeNote = await put(`/api/notes/${note.body.note.noteId}`, { content: "Bob was here" }, bob)
    expect(changeNote.status).toBe(404)
    expect(changeNote.body).toEqual({ message: NOTE_ERROR_NOT_FOUND })
    expect((await del(`/api/notes/${note.body.note.noteId}`, bob)).status).toBe(404)

    // All of it is still Alice's, unchanged
    const list = await get("/api/saved-properties", alice)
    expect(list.body.total).toBe(1)
    expect(list.body.savedProperties[0].note.content).toBe("Alice's note")
    expect((await get("/api/my-open-houses", alice)).body.counts.upcoming).toBe(1)

    // Bob saves the same listing: one listing in the database, two saves
    expect((await post("/api/saved-properties", { externalId: "mock-1" }, bob)).status).toBe(201)
    expect(await prisma.property.count()).toBe(1)
    expect(await prisma.savedProperty.count()).toBe(2)
  })

  it("cannot plan an open house that is over, that does not exist, or that belongs to another listing", async () => {
    const alice = await signUp("alice@example.com")

    const over = await post("/api/my-open-houses", { propertyExternalId: "mock-2", openHouseExternalId: "mock-2-0" }, alice)
    const unknown = await post("/api/my-open-houses", { propertyExternalId: "mock-1", openHouseExternalId: "mock-1-9" }, alice)
    const otherListing = await post("/api/my-open-houses", { propertyExternalId: "mock-1", openHouseExternalId: "mock-4-0" }, alice)
    const noListing = await post("/api/my-open-houses", { propertyExternalId: "mock-999", openHouseExternalId: "mock-1-0" }, alice)

    expect(over.status).toBe(409)
    expect(over.body).toEqual({ message: MY_OPEN_HOUSE_ERROR_NOT_AVAILABLE })
    expect(unknown.status).toBe(404)
    expect(unknown.body).toEqual({ message: MY_OPEN_HOUSE_ERROR_NOT_FOUND })
    expect(otherListing.status).toBe(404)
    expect(noListing.status).toBe(404)
    expect(await prisma.userOpenHouse.count()).toBe(0)
  })

  it("cannot reach the areas of the AGENT and the ADMIN, and cannot do anything without logging in", async () => {
    const alice = await signUp("alice@example.com")

    for (const path of ["/api/agent/profile", "/api/agent/my-properties", "/api/admin/accounts", "/api/admin/agencies"]) {
      expect((await get(path, alice)).status).toBe(403)
    }
    expect((await post("/api/admin/agents", {}, alice)).status).toBe(403)

    for (const path of ["/api/users/me", "/api/saved-properties", "/api/my-open-houses", "/api/notifications", "/api/properties/mock-1"]) {
      expect((await get(path)).status).toBe(401)
    }
    expect((await post("/api/properties/search", BRISBANE)).status).toBe(401)
  })

  it("cannot make itself an ADMIN or an AGENT by registering with a role", async () => {
    const res = await post("/api/auth/register", { ...person("mallory@example.com"), role: "ADMIN" })

    expect(res.status).toBe(201)
    expect(await prisma.user.findUniqueOrThrow({ where: { email: "mallory@example.com" } })).toMatchObject({ role: "USER" })
    expect((await get("/api/admin/accounts", cookieOf(res))).status).toBe(403)
  })

  it("lets only one of two registrations with the same e-mail at the same moment through", async () => {
    const results = await Promise.all([
      post("/api/auth/register", person("race@example.com", "First")),
      post("/api/auth/register", person("race@example.com", "Second")),
    ])

    expect(results.map((res) => res.status).sort()).toEqual([201, 409])
    expect(await prisma.user.count()).toBe(1)
  })

  it("saves a listing once when the same save is sent twice at the same moment", async () => {
    const alice = await signUp("alice@example.com")

    const results = await Promise.all([
      post("/api/saved-properties", { externalId: "mock-1" }, alice),
      post("/api/saved-properties", { externalId: "mock-1" }, alice),
    ])

    expect(results.map((res) => res.status).sort()).toEqual([200, 201])
    expect(results[0]!.body.savedProperty.savedPropertyId).toBe(results[1]!.body.savedProperty.savedPropertyId)
    expect(await prisma.savedProperty.count()).toBe(1)
    expect(await prisma.property.count()).toBe(1)
  })
})

describe("the journey of an AGENT", () => {
  it("is made by an admin, logs in, edits the profile, shows in the directory, follows a listing and reads its figures", async () => {
    // The admin makes the agent: the account, the profile and the agency are in the database
    const admin = await signInAsAdmin()
    const created = await createAgent(admin)
    expect(created.status).toBe(201)
    expect(created.body.agencyCreated).toBe(true)
    const { userId, agentId } = idsOf(created)
    const row = await prisma.user.findUniqueOrThrow({
      where: { user_id: userId },
      include: { agentProfile: { include: { agency: true, serviceAreas: true } } },
    })
    expect(row).toMatchObject({ role: "AGENT", status: "ACTIVE", is_deleted: false, email: "agent@example.com" })
    expect(row.agentProfile).toMatchObject({ agent_id: agentId, license_number: "LIC-100", published: true })
    expect(row.agentProfile?.agency).toMatchObject({ name: "Riverside Realty", suburb: "Brisbane", postcode: "4000" })
    expect(row.password_hash).not.toBe(PASSWORD)

    // The agent logs in and is an AGENT
    const login = await signIn("agent@example.com")
    expect(login.status).toBe(200)
    const agent = cookieOf(login)
    expect((await get("/api/users/me", agent)).body.user).toMatchObject({ role: "AGENT", email: "agent@example.com" })

    // The own profile: what the admin entered, with the login e-mail (read only)
    const profile = await get("/api/agent/profile", agent)
    expect(profile.status).toBe(200)
    expect(profile.body.profile).toMatchObject({
      agentId,
      email: "agent@example.com",
      licenseNumber: "LIC-100",
      published: true,
      agency: { name: "Riverside Realty" },
    })

    // The agent edits the profile (all of it is sent): the contact e-mail is written in lower case, the areas are kept
    const edited = await put(
      "/api/agent/profile",
      {
        name: "Agent Smith",
        phone: null,
        contactEmail: "Contact@Agent.example.com",
        bio: "Twenty years in Brisbane.",
        profileImage: null,
        website: "https://agent.example.com",
        serviceAreas: ["Brisbane", "4000"],
        published: true,
      },
      agent,
    )
    expect(edited.status).toBe(200)
    expect(edited.body.profile).toMatchObject({
      contactEmail: "contact@agent.example.com",
      bio: "Twenty years in Brisbane.",
      website: "https://agent.example.com",
      serviceAreas: ["Brisbane", "4000"],
    })
    expect(await prisma.agentServiceArea.count({ where: { agent_id: agentId } })).toBe(2)

    // The public directory shows the agent to anyone, without the login e-mail
    const directory = await get("/api/agents?area=4000")
    expect(directory.status).toBe(200)
    expect(directory.body.agents.map((item: { agentId: number }) => item.agentId)).toContain(agentId)
    const publicProfile = await get(`/api/agents/${agentId}`)
    expect(publicProfile.status).toBe(200)
    expect(JSON.stringify(directory.body)).not.toContain("agent@example.com")
    expect(JSON.stringify(publicProfile.body)).not.toContain("agent@example.com")

    // Two users show interest in the listing: one saves it and plans an open house, the other only saves it
    const alice = await signUp("alice@example.com", "Alice")
    const bob = await signUp("bob@example.com", "Bob")
    await post("/api/saved-properties", { externalId: "mock-1" }, alice)
    await post("/api/my-open-houses", { propertyExternalId: "mock-1", openHouseExternalId: "mock-1-0" }, alice)
    await post("/api/saved-properties", { externalId: "mock-1" }, bob)

    // The agent follows the listing (once), and sees the figures in the list
    const tracked = await post("/api/agent/my-properties", { externalId: "mock-1" }, agent)
    expect(tracked.status).toBe(201)
    const trackedId = tracked.body.trackedProperty.trackedId as number
    const trackedAgain = await post("/api/agent/my-properties", { externalId: "mock-1" }, agent)
    expect(trackedAgain.status).toBe(200)
    expect(trackedAgain.body.trackedProperty.trackedId).toBe(trackedId)
    expect(await prisma.agentTrackedProperty.count()).toBe(1)
    const list = await get("/api/agent/my-properties", agent)
    expect(list.status).toBe(200)
    expect(list.body.total).toBe(1)
    expect(list.body.trackedProperties[0]).toMatchObject({ trackedId, saveCount: 2, openHouseInterestCount: 1 })
    expect(list.body.trackedProperties[0].property.externalId).toBe("mock-1")

    // The figures of the listing: counted from the database, and about nobody in particular
    const analytics = await get(`/api/agent/my-properties/${trackedId}/analytics`, agent)
    expect(analytics.status).toBe(200)
    expect(analytics.body).toMatchObject({ trackedId, period: "6m", saves: { allTime: 2, inPeriod: 2 }, openHouseInterest: { allTime: 1, inPeriod: 1 } })
    expect(analytics.body.upcoming).toEqual(
      expect.arrayContaining([expect.objectContaining({ externalId: "mock-1-0", interestCount: 1 })]),
    )
    expect(Array.isArray(analytics.body.trend.buckets)).toBe(true)
    const text = JSON.stringify(analytics.body)
    for (const secret of ["alice@example.com", "bob@example.com", "Alice", "Bob"]) {
      expect(text).not.toContain(secret)
    }
    expect((await get(`/api/agent/my-properties/${trackedId}/analytics?period=2y`, agent)).status).toBe(400)

    // The agent stops following the listing: it is gone from the list and the figures, and the saves of the users stay
    expect((await del(`/api/agent/my-properties/${trackedId}`, agent)).status).toBe(204)
    expect((await get("/api/agent/my-properties", agent)).body.total).toBe(0)
    const gone = await get(`/api/agent/my-properties/${trackedId}/analytics`, agent)
    expect(gone.status).toBe(404)
    expect(gone.body).toEqual({ message: AGENT_ERROR_TRACKED_NOT_FOUND })
    expect(await prisma.savedProperty.count()).toBe(2)
  })

  it("keeps the followed listings of one agent away from another agent", async () => {
    const admin = await signInAsAdmin()
    const first = await agentSession(admin, { email: "first@example.com", licenseNumber: "LIC-1" })
    const second = await agentSession(admin, { email: "second@example.com", licenseNumber: "LIC-2" })
    const mine = await post("/api/agent/my-properties", { externalId: "mock-1" }, first.cookie)
    const trackedId = mine.body.trackedProperty.trackedId as number

    // The second agent follows the same listing and has a row of their own
    const theirs = await post("/api/agent/my-properties", { externalId: "mock-1" }, second.cookie)
    expect(theirs.status).toBe(201)
    expect(theirs.body.trackedProperty.trackedId).not.toBe(trackedId)

    // The row of the first agent is not reachable for the second one: the same answer as for a row that does not exist
    const analytics = await get(`/api/agent/my-properties/${trackedId}/analytics`, second.cookie)
    expect(analytics.status).toBe(404)
    expect(analytics.body).toEqual({ message: AGENT_ERROR_TRACKED_NOT_FOUND })
    expect((await del(`/api/agent/my-properties/${trackedId}`, second.cookie)).status).toBe(404)
    expect((await get("/api/agent/my-properties", first.cookie)).body.total).toBe(1)
    expect(await prisma.agentTrackedProperty.count()).toBe(2)

    // The two agents work for the same agency: one agency in the database
    expect(await prisma.agency.count()).toBe(1)
  })

  it("cannot use the areas of the USER and the ADMIN", async () => {
    const admin = await signInAsAdmin()
    const agent = await agentSession(admin)

    for (const path of ["/api/saved-properties", "/api/my-open-houses", "/api/notifications", "/api/admin/accounts", "/api/admin/agencies"]) {
      expect((await get(path, agent.cookie)).status).toBe(403)
    }
    expect((await post("/api/saved-properties", { externalId: "mock-1" }, agent.cookie)).status).toBe(403)
    expect((await post("/api/admin/agents", {}, agent.cookie)).status).toBe(403)
  })

  it("is not listed in the directory when the profile is not published, and is listed again when it is", async () => {
    const admin = await signInAsAdmin()
    const agent = await agentSession(admin)
    const body = {
      name: "Agent Smith",
      phone: null,
      contactEmail: null,
      bio: null,
      profileImage: null,
      website: null,
      serviceAreas: [],
    }

    expect((await put("/api/agent/profile", { ...body, published: false }, agent.cookie)).status).toBe(200)
    const hidden = await get(`/api/agents/${agent.agentId}`)
    expect(hidden.status).toBe(404)
    expect(hidden.body).toEqual({ message: AGENT_ERROR_NOT_FOUND })
    expect((await get("/api/agents?area=4000")).body.agents.map((item: { agentId: number }) => item.agentId)).not.toContain(agent.agentId)

    expect((await put("/api/agent/profile", { ...body, published: true }, agent.cookie)).status).toBe(200)
    expect((await get(`/api/agents/${agent.agentId}`)).status).toBe(200)
  })

  it("has nothing to work with when the account has no profile", async () => {
    await prisma.user.create({
      data: { name: "No Profile", email: "bare@example.com", password_hash: await bcrypt.hash(PASSWORD, 4), role: "AGENT" },
    })
    const login = await signIn("bare@example.com")

    const res = await get("/api/agent/my-properties", cookieOf(login))

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ message: AGENT_ERROR_NO_PROFILE })
  })
})

describe("the journey of an ADMIN", () => {
  it("makes an agent, finds the agent in the lists, disables, enables and deletes the account", async () => {
    const admin = await signInAsAdmin()
    const alice = await signUp("alice@example.com", "Alice")

    // The agent is made: the agency is new, and the lists show the agent and the user (never the admin)
    const created = await createAgent(admin)
    expect(created.status).toBe(201)
    const { userId, agentId } = idsOf(created)
    const agencies = await get("/api/admin/agencies", admin)
    expect(agencies.status).toBe(200)
    expect(agencies.body.agencies).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "Riverside Realty", agentCount: 1 })]),
    )
    const accounts = await get("/api/admin/accounts", admin)
    expect(accounts.status).toBe(200)
    expect(accounts.body.total).toBe(2)
    expect(accounts.body.accounts.map((item: { userId: number }) => item.userId)).toContain(userId)
    expect(JSON.stringify(accounts.body)).not.toContain("admin@example.com")
    expect((await get(`/api/admin/agents/${agentId}`, admin)).body.agent).toMatchObject({ agentId, userId, email: "agent@example.com" })

    // The agent works: logged in, and listed in the directory
    const agent = cookieOf(await signIn("agent@example.com"))
    expect((await get("/api/users/me", agent)).status).toBe(200)
    expect((await get(`/api/agents/${agentId}`)).status).toBe(200)

    // Disabled: the session that was open stops at once, the login is refused, the agent is out of the directory, and the user is not touched
    const disabled = await put(`/api/admin/accounts/${userId}`, { status: "DISABLED" }, admin)
    expect(disabled.status).toBe(200)
    expect(disabled.body.account.status).toBe("DISABLED")
    expect((await get("/api/users/me", agent)).body).toEqual({ message: AUTH_ERROR_INVALID_SESSION })
    expect((await signIn("agent@example.com")).body).toEqual({ message: AUTH_ERROR_ACCOUNT_DISABLED })
    expect((await get(`/api/agents/${agentId}`)).status).toBe(404)
    expect((await get("/api/users/me", alice)).status).toBe(200)

    // Enabled again: the login works, and the agent is back in the directory
    expect((await put(`/api/admin/accounts/${userId}`, { status: "ACTIVE" }, admin)).status).toBe(200)
    expect((await signIn("agent@example.com")).status).toBe(200)
    expect((await get(`/api/agents/${agentId}`)).status).toBe(200)

    // Deleted: the account is only marked, the login fails like a wrong password, and the agency has no agent any more
    expect((await del(`/api/admin/agents/${agentId}`, admin)).status).toBe(204)
    const deleted = await prisma.user.findUniqueOrThrow({ where: { user_id: userId } })
    expect(deleted.is_deleted).toBe(true)
    expect(deleted.deleted_at).not.toBeNull()
    expect(await prisma.agentProfile.count()).toBe(1)
    expect((await signIn("agent@example.com")).body).toEqual({ message: AUTH_ERROR_INVALID_CREDENTIALS })
    expect((await get(`/api/admin/agents/${agentId}`, admin)).status).toBe(404)
    expect((await get(`/api/agents/${agentId}`)).status).toBe(404)
    const emptied = await get("/api/admin/agencies", admin)
    expect(emptied.body.agencies).toEqual(expect.arrayContaining([expect.objectContaining({ name: "Riverside Realty", agentCount: 0 })]))
    expect((await get("/api/admin/accounts", admin)).body.total).toBe(1)

    // The e-mail of a deleted account stays taken, for a new agent and for a new registration
    const again = await createAgent(admin)
    expect(again.status).toBe(409)
    expect(again.body).toEqual({ message: ADMIN_ERROR_EMAIL_TAKEN })
    expect((await post("/api/auth/register", person("agent@example.com"))).status).toBe(409)
    expect(await prisma.user.count({ where: { email: "agent@example.com" } })).toBe(1)
  })

  it("cannot change, disable or delete an ADMIN, not even itself, and cannot use the areas of the USER", async () => {
    const admin = await signInAsAdmin()
    const adminRow = await prisma.user.findUniqueOrThrow({ where: { email: "admin@example.com" } })

    const disable = await put(`/api/admin/accounts/${adminRow.user_id}`, { status: "DISABLED", name: "Hacked" }, admin)
    const remove = await del(`/api/admin/accounts/${adminRow.user_id}`, admin)

    expect(disable.status).toBe(403)
    expect(disable.body).toEqual({ message: USER_ERROR_ADMIN_PROTECTED })
    expect(remove.status).toBe(403)
    expect(remove.body).toEqual({ message: USER_ERROR_ADMIN_PROTECTED })
    expect(await prisma.user.findUniqueOrThrow({ where: { user_id: adminRow.user_id } })).toMatchObject({
      name: "Admin",
      status: "ACTIVE",
      is_deleted: false,
    })
    for (const path of ["/api/saved-properties", "/api/my-open-houses", "/api/notifications", "/api/agent/profile"]) {
      expect((await get(path, admin)).status).toBe(403)
    }
  })

  it("does not give an e-mail to an agent when a user has it, whatever the letters", async () => {
    const admin = await signInAsAdmin()
    await signUp("alice@example.com")

    const res = await createAgent(admin, { email: "ALICE@Example.com" })

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ message: ADMIN_ERROR_EMAIL_TAKEN })
    expect(await prisma.user.count()).toBe(2)
    expect(await prisma.agency.count()).toBe(0)
    expect(await prisma.agentProfile.count()).toBe(0)
  })

  it("makes one agent, and one agency, when the same agent is sent twice at the same moment", async () => {
    const admin = await signInAsAdmin()

    const results = await Promise.all([createAgent(admin), createAgent(admin)])

    expect(results.map((res) => res.status).sort()).toEqual([201, 409])
    expect(await prisma.user.count({ where: { role: "AGENT" } })).toBe(1)
    expect(await prisma.agentProfile.count()).toBe(1)
    expect(await prisma.agency.count()).toBe(1)
  })
})
