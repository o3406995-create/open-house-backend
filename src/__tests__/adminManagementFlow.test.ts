import { describe, it, expect, jest, beforeAll, afterAll, beforeEach, afterEach } from "@jest/globals"
import express, { type Express } from "express"
import cookieParser from "cookie-parser"
import jwt from "jsonwebtoken"
import bcrypt from "bcrypt"
import request from "supertest"
import { errorHandler } from "../middleware/errorHandler.js"
import { findSameAgency } from "../helper/agency.js"
import { resolveAgency } from "../repositories/agencyChoice.js"
import { accountColumns, emailTakenByAnother } from "../repositories/accountChange.js"
import { given } from "../helper/given.js"
import {
  AUTH_COOKIE_NAME,
  AUTH_ERROR_ACCOUNT_DISABLED,
  AUTH_ERROR_INVALID_CREDENTIALS,
  AUTH_ERROR_INVALID_SESSION,
  AUTH_ERROR_NOT_AUTHENTICATED,
} from "../constants/auth.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import { PRISMA_UNIQUE_CONSTRAINT_CODE } from "../constants/savedProperty.js"
import {
  ADMIN_ERROR_AGENCY_CHOICE,
  ADMIN_ERROR_AGENCY_NOT_FOUND,
  ADMIN_ERROR_EMAIL_TAKEN,
  AGENCY_ERROR_PAGE_SIZE,
} from "../constants/admin.js"
import {
  ACCOUNT_ERROR_ID,
  ACCOUNT_ERROR_ROLE,
  ACCOUNT_ERROR_STATUS,
  ADMIN_UPDATE_EMPTY_PATH,
  ADMIN_UPDATE_ERROR_EMPTY,
} from "../constants/account.js"
import { AGENT_ERROR_ID, AGENT_ERROR_NOT_FOUND } from "../constants/agentDirectory.js"
import { AGENT_PROFILE_ERROR_AGENCY_BOTH, AGENT_PROFILE_ERROR_AREAS } from "../constants/agentProfile.js"
import { USER_ERROR_ADMIN_PROTECTED, USER_ERROR_NOT_FOUND } from "../constants/user.js"

// The real routes of /api/admin (agents, agencies, accounts), together with the real login (/api/auth/login) and /api/users/me, from the request to
// the answer: the login and role checks, validators, controllers, services, mappers and helpers. Only the database is a fake: the
// repositories are replaced by a small store in memory that keeps the rules of the database that matter here (an e-mail belongs to
// one account, also to a deleted one; an admin is never written or deleted; a deleted account stays in the tables; an agent
// account has one profile). The clock is fixed. The queries themselves are tested in the repository tests, with their conditions (for
// example user.repository.test.ts pins "never an admin" and "only marks the row" for the delete). Whether a statement is atomic in
// the real database is not tested here: two requests at once only show how the services cope with the second answer. The modules are loaded
// AFTER the fakes are registered (see savedProperty.service.test.ts for why).
//
// The fake rows carry more than the real queries select (the hash of the password, for one): what is built field by field by a mapper
// must not let it through, and the privacy tests check that.
const SECRET = "admin-flow-test-secret"
const NOW = new Date("2026-12-09T05:00:00.000Z")
const PASSWORD = "Password123!"

// The accounts of the store (see seed)
const ADMIN = 1
const ALICE = 2 // USER
const BOB = 3 // USER
const DAVE = 4 // AGENT, agent 1, agency 1
const ERIN = 5 // AGENT, agent 2, agency 2
const CARL = 6 // USER, disabled
const DORA = 7 // USER, deleted
const GUS = 8 // AGENT with no profile yet
const HANK = 9 // AGENT, agent 3, agency 1, deleted

interface StoredUser {
  user_id: number
  name: string
  email: string
  phone: string | null
  role: "USER" | "AGENT" | "ADMIN"
  status: "ACTIVE" | "DISABLED"
  is_deleted: boolean
  deleted_at: Date | null
  password_hash: string
  created_at: Date
  updated_at: Date
}
interface StoredAgency {
  agency_id: number
  name: string
  address: string | null
  suburb: string | null
  state: string | null
  postcode: string | null
  phone: string | null
  email: string | null
  website: string | null
}
interface StoredProfile {
  agent_id: number
  user_id: number
  agency_id: number
  license_number: string
  bio: string | null
  profile_image: string | null
  website: string | null
  contact_email: string | null
  published: boolean
  created_at: Date
  updated_at: Date
}
interface StoredArea {
  area_id: number
  agent_id: number
  area: string
}

let users: StoredUser[]
let agencies: StoredAgency[]
let profiles: StoredProfile[]
let areas: StoredArea[]
let nextId: number
// When true the look-up by e-mail finds nobody: the e-mail was taken between the look and the write
let lookupIsBlind: boolean
let PASSWORD_HASH: string

const nextNumber = () => ++nextId
const userOf = (userId: number) => users.find((item) => item.user_id === userId) as StoredUser
const agencyOf = (agencyId: number) => agencies.find((item) => item.agency_id === agencyId) as StoredAgency
const existingAgent = (agentId: number) =>
  profiles.find((item) => {
    const user = userOf(item.user_id)
    return item.agent_id === agentId && user.role === "AGENT" && !user.is_deleted
  })
const uniqueError = () => Object.assign(new Error("Unique constraint failed"), { code: PRISMA_UNIQUE_CONSTRAINT_CODE })

const user = (id: number, name: string, email: string, role: StoredUser["role"], month: string, extra: Partial<StoredUser> = {}): StoredUser => ({
  user_id: id,
  name,
  email,
  phone: null,
  role,
  status: "ACTIVE",
  is_deleted: false,
  deleted_at: null,
  password_hash: PASSWORD_HASH,
  created_at: new Date(`2026-${month}-01T00:00:00.000Z`),
  updated_at: new Date(`2026-${month}-01T00:00:00.000Z`),
  ...extra,
})

function seed() {
  nextId = 100
  lookupIsBlind = false
  users = [
    user(ADMIN, "Ada Admin", "ada@example.com", "ADMIN", "01"),
    user(ALICE, "Alice Walker", "alice@example.com", "USER", "02", { phone: "0400 000 001" }),
    user(BOB, "Bob Stone", "bob@example.com", "USER", "03"),
    user(DAVE, "Dave Agent", "dave@example.com", "AGENT", "04"),
    user(ERIN, "Erin Agent", "erin@example.com", "AGENT", "05"),
    user(CARL, "Carl Disabled", "carl@example.com", "USER", "06", { status: "DISABLED" }),
    user(DORA, "Dora Deleted", "dora@example.com", "USER", "07", { is_deleted: true, deleted_at: new Date("2026-07-02T00:00:00.000Z") }),
    user(GUS, "Gus NoProfile", "gus@example.com", "AGENT", "08"),
    user(HANK, "Hank Gone", "hank@example.com", "AGENT", "09", { is_deleted: true, deleted_at: new Date("2026-09-02T00:00:00.000Z") }),
  ]
  agencies = [
    { agency_id: 1, name: "Riverside Realty", address: "1 River Street", suburb: "Brisbane", state: "QLD", postcode: "4000", phone: "07 1234 5678", email: "info@riverside.example.com", website: "https://riverside.example.com" },
    { agency_id: 2, name: "Harbour Homes", address: null, suburb: "Sydney", state: "NSW", postcode: "2000", phone: null, email: null, website: null },
    { agency_id: 3, name: "Empty Agency", address: null, suburb: "Melbourne", state: "VIC", postcode: "3000", phone: null, email: null, website: null },
  ]
  const profile = (agentId: number, userId: number, agencyId: number, license: string, extra: Partial<StoredProfile> = {}): StoredProfile => ({
    agent_id: agentId,
    user_id: userId,
    agency_id: agencyId,
    license_number: license,
    bio: null,
    profile_image: null,
    website: null,
    contact_email: null,
    published: false,
    created_at: new Date("2026-04-02T00:00:00.000Z"),
    updated_at: new Date("2026-04-02T00:00:00.000Z"),
    ...extra,
  })
  profiles = [
    profile(1, DAVE, 1, "LIC-001", {
      bio: "Dave knows the river suburbs.",
      website: "https://dave.example.com",
      contact_email: "dave.contact@example.com",
      published: true,
    }),
    profile(2, ERIN, 2, "LIC-002"),
    profile(3, HANK, 1, "LIC-003"),
  ]
  areas = [
    { area_id: 1, agent_id: 1, area: "Brisbane" },
    { area_id: 2, agent_id: 1, area: "4000" },
  ]
}

// Everything that is stored, as text: what an answer must not change when it fails
const snapshot = () => JSON.stringify({ users, agencies, profiles, areas })

const agentRow = (item: StoredProfile) => {
  const account = userOf(item.user_id)
  return {
    agent_id: item.agent_id,
    bio: item.bio,
    profile_image: item.profile_image,
    website: item.website,
    license_number: item.license_number,
    contact_email: item.contact_email,
    published: item.published,
    created_at: item.created_at,
    updated_at: item.updated_at,
    user: { user_id: account.user_id, name: account.name, email: account.email, phone: account.phone, status: account.status, password_hash: account.password_hash },
    serviceAreas: areas
      .filter((area) => area.agent_id === item.agent_id)
      .sort((a, b) => a.area_id - b.area_id)
      .map((area) => ({ area: area.area })),
    agency: { ...agencyOf(item.agency_id) },
  }
}

// The columns that the list and the update of an account read, and the hash of the password that they do not
const accountRow = (account: StoredUser) => ({
  user_id: account.user_id,
  name: account.name,
  email: account.email,
  phone: account.phone,
  role: account.role,
  status: account.status,
  created_at: account.created_at,
  password_hash: account.password_hash,
})

const ownerOfEmail = async (email: string) => {
  const found = users.find((item) => item.email === email)
  return found ? { user_id: found.user_id } : null
}

let app: Express
let originalSecret: string | undefined

beforeAll(async () => {
  originalSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = SECRET
  PASSWORD_HASH = await bcrypt.hash(PASSWORD, 4)

  jest.doMock("../repositories/user.repository.js", () => ({
    userRepository: {
      findByEmail: async (email: string) => (lookupIsBlind ? null : (users.find((item) => item.email === email) ?? null)),
      findById: async (userId: number) => users.find((item) => item.user_id === userId) ?? null,
      findActiveById: async (userId: number) =>
        users.find((item) => item.user_id === userId && !item.is_deleted && item.status === "ACTIVE") ?? null,
      setTimeZone: async () => undefined,
      // One statement that only matches an account that is not deleted and not an ADMIN
      softDelete: async (userId: number) => {
        const found = users.find((item) => item.user_id === userId && !item.is_deleted && item.role !== "ADMIN")
        if (!found) return false
        found.is_deleted = true
        found.deleted_at = new Date()
        return true
      },
    },
  }))

  jest.doMock("../repositories/activityLog.repository.js", () => ({
    activityLogRepository: {
      // The login records are not what is tested here
      create: async () => undefined,
    },
  }))

  jest.doMock("../repositories/admin.repository.js", () => ({
    adminRepository: {
      // One transaction: the agency (found or made), the account and the profile. The e-mail is looked at before anything is
      // written, so that a clash leaves nothing behind.
      createAgentWithProfile: async (record: {
        name: string
        email: string
        password_hash: string
        license_number: string
        agency:
          | { kind: "existing"; agencyId: number }
          | { kind: "new"; agency: { name: string; address?: string; suburb: string; state: string; postcode: string; phone?: string; email?: string; website?: string } }
      }) => {
        let agency: StoredAgency | null | undefined
        if (record.agency.kind === "existing") {
          const wanted = record.agency.agencyId
          agency = agencies.find((item) => item.agency_id === wanted)
          if (!agency) return { found: false as const }
        } else {
          const input = record.agency.agency
          agency = findSameAgency(
            agencies.filter((item) => item.postcode === input.postcode),
            input.name,
          )
        }

        if (users.some((item) => item.email === record.email)) throw uniqueError()

        let agencyCreated = false
        if (!agency) {
          const input = (record.agency as { kind: "new"; agency: { name: string; address?: string; suburb: string; state: string; postcode: string; phone?: string; email?: string; website?: string } }).agency
          agency = {
            agency_id: nextNumber(),
            name: input.name,
            address: input.address ?? null,
            suburb: input.suburb,
            state: input.state,
            postcode: input.postcode,
            phone: input.phone ?? null,
            email: input.email ?? null,
            website: input.website ?? null,
          }
          agencies.push(agency)
          agencyCreated = true
        }

        const created: StoredUser = {
          user_id: nextNumber(),
          name: record.name,
          email: record.email,
          phone: null,
          role: "AGENT",
          status: "ACTIVE",
          is_deleted: false,
          deleted_at: null,
          password_hash: record.password_hash,
          created_at: new Date(),
          updated_at: new Date(),
        }
        users.push(created)
        const profile: StoredProfile = {
          agent_id: nextNumber(),
          user_id: created.user_id,
          agency_id: agency.agency_id,
          license_number: record.license_number,
          bio: null,
          profile_image: null,
          website: null,
          contact_email: null,
          published: false,
          created_at: new Date(),
          updated_at: new Date(),
        }
        profiles.push(profile)

        return {
          found: true as const,
          user: {
            user_id: created.user_id,
            name: created.name,
            email: created.email,
            phone: created.phone,
            role: created.role,
            status: created.status,
            created_at: created.created_at,
            updated_at: created.updated_at,
          },
          profile: { agent_id: profile.agent_id, license_number: profile.license_number },
          agency: { agency_id: agency.agency_id, name: agency.name, suburb: agency.suburb, state: agency.state, postcode: agency.postcode },
          agencyCreated,
        }
      },

      // By name (capitals do not matter here), with the agents that are not deleted
      listAgencies: async ({ q, page, pageSize }: { q?: string | undefined; page: number; pageSize: number }) => {
        const found = agencies
          .filter((item) => q === undefined || item.name.toLowerCase().includes(q.toLowerCase()))
          .sort((a, b) => a.name.localeCompare(b.name) || a.agency_id - b.agency_id)
        const records = found.slice((page - 1) * pageSize, page * pageSize).map((item) => ({
          agency_id: item.agency_id,
          name: item.name,
          suburb: item.suburb,
          state: item.state,
          postcode: item.postcode,
          _count: { agents: profiles.filter((profile) => profile.agency_id === item.agency_id && !userOf(profile.user_id).is_deleted).length },
        }))
        return { records, total: found.length }
      },
    },
  }))

  jest.doMock("../repositories/adminAgent.repository.js", () => ({
    adminAgentRepository: {
      findUserId: async (agentId: number) => existingAgent(agentId)?.user_id ?? null,
      findById: async (agentId: number) => {
        const found = existingAgent(agentId)
        return found ? agentRow(found) : null
      },
      // It looks first and writes after, as the transaction does: when anything fails, nothing has been written
      update: async (
        agentId: number,
        record: {
          name?: string
          email?: string
          phone?: string | null
          status?: "ACTIVE" | "DISABLED"
          license_number?: string
          contact_email?: string | null
          bio?: string | null
          profile_image?: string | null
          website?: string | null
          published?: boolean
          serviceAreas?: string[]
          agency: Parameters<typeof resolveAgency>[1]
        },
      ) => {
        const current = existingAgent(agentId)
        if (!current) return { kind: "not_found" as const }

        if (await emailTakenByAnother(ownerOfEmail, current.user_id, record.email)) return { kind: "email_taken" as const }

        const agency = await resolveAgency(current.agency_id, record.agency, {
          findById: async (id) => (agencies.some((item) => item.agency_id === id) ? { agency_id: id } : null),
          findByPostcode: async (postcode) =>
            agencies.filter((item) => item.postcode === postcode).map((item) => ({ agency_id: item.agency_id, name: item.name })),
          create: async (data) => {
            const made: StoredAgency = { agency_id: nextNumber(), ...data }
            agencies.push(made)
            return { agency_id: made.agency_id }
          },
        })
        if (!agency.found) return { kind: "agency_not_found" as const }

        Object.assign(userOf(current.user_id), accountColumns(record), { updated_at: new Date() })
        Object.assign(
          current,
          given({
            license_number: record.license_number,
            contact_email: record.contact_email,
            bio: record.bio,
            profile_image: record.profile_image,
            website: record.website,
            published: record.published,
          }),
          record.agency.kind === "keep" ? {} : { agency_id: agency.agencyId },
          { updated_at: new Date() },
        )

        if (record.serviceAreas !== undefined) {
          areas = areas.filter((item) => item.agent_id !== current.agent_id)
          for (const area of record.serviceAreas) areas.push({ area_id: nextNumber(), agent_id: current.agent_id, area })
        }

        return { kind: "updated" as const, row: agentRow(current) }
      },
    },
  }))

  jest.doMock("../repositories/adminAccount.repository.js", () => ({
    adminAccountRepository: {
      // Not deleted, never an ADMIN, newest first
      findCandidates: async ({ role, status }: { role?: string; status?: string }) =>
        users
          .filter((item) => !item.is_deleted && (role === undefined ? item.role !== "ADMIN" : item.role === role) && (status === undefined || item.status === status))
          .sort((a, b) => b.created_at.getTime() - a.created_at.getTime() || b.user_id - a.user_id)
          .map(accountRow),
      findAgentInfo: async (userIds: number[]) =>
        profiles
          .filter((item) => userIds.includes(item.user_id))
          .map((item) => ({
            user_id: item.user_id,
            agent_id: item.agent_id,
            agency: { agency_id: item.agency_id, name: agencyOf(item.agency_id).name },
          })),
    },
  }))

  jest.doMock("../repositories/adminAccountUpdate.repository.js", () => ({
    adminAccountUpdateRepository: {
      // An ADMIN is never written through this, whatever was checked before
      update: async (userId: number, fields: Parameters<typeof accountColumns>[0]) => {
        const current = users.find((item) => item.user_id === userId && !item.is_deleted && item.role !== "ADMIN")
        if (!current) return { kind: "not_found" as const }

        if (await emailTakenByAnother(ownerOfEmail, userId, fields.email)) return { kind: "email_taken" as const }

        Object.assign(current, accountColumns(fields), { updated_at: new Date() })
        return { kind: "updated" as const, row: accountRow(current) }
      },
    },
  }))

  const auth = await import("../routes/auth.routes.js")
  const me = await import("../routes/users.routes.js")
  const admin = await import("../routes/admin.routes.js")

  app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use("/api/auth", auth.default)
  app.use("/api/users", me.default)
  app.use("/api/admin", admin.default)
  app.use(errorHandler)
})

afterAll(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalSecret
})

beforeEach(() => {
  seed()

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

// The token only says who. The role that counts comes from the account lookup, so a token can claim any role.
const as = (userId: number, claimedRole = "ADMIN") => `${AUTH_COOKIE_NAME}=${jwt.sign({ sub: String(userId), role: claimedRole }, SECRET)}`

type Method = "get" | "post" | "put" | "delete"
const call = (method: Method, path: string, userId?: number, body?: object) => {
  const req = request(app)[method](path)
  if (userId !== undefined) req.set("Cookie", as(userId))
  return body === undefined ? req : req.send(body)
}
const get = (path: string, userId = ADMIN) => call("get", path, userId)
const post = (path: string, body: object, userId = ADMIN) => call("post", path, userId, body)
const put = (path: string, body: object, userId = ADMIN) => call("put", path, userId, body)
const del = (path: string, userId = ADMIN) => call("delete", path, userId)

const login = (email: string, password = PASSWORD) => request(app).post("/api/auth/login").send({ email, password })
const cookieOf = (res: { headers: Record<string, unknown> }) => {
  const header = res.headers["set-cookie"] as string[] | string | undefined
  const first = Array.isArray(header) ? header[0] : header
  return String(first).split(";")[0] as string
}
const whoAmI = (cookie: string) => request(app).get("/api/users/me").set("Cookie", cookie)

const agentBody = (overrides: object = {}) => ({
  name: "New Agent",
  email: "new.agent@example.com",
  password: PASSWORD,
  licenseNumber: "LIC-900",
  agencyId: 1,
  ...overrides,
})
const newAgency = (overrides: object = {}) => ({
  name: "Sunrise Realty",
  suburb: "Perth",
  state: "WA",
  postcode: "6000",
  ...overrides,
})

const sorted = (value: object) => Object.keys(value).sort()
const ids = (rows: { userId: number }[]) => rows.map((row) => row.userId)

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

interface Route {
  name: string
  method: Method
  path: string
}
// Every endpoint that only an ADMIN may use
const ROUTES: Route[] = [
  { name: "create an agent", method: "post", path: "/api/admin/agents" },
  { name: "list the agencies", method: "get", path: "/api/admin/agencies" },
  { name: "read an agent", method: "get", path: "/api/admin/agents/1" },
  { name: "change an agent", method: "put", path: "/api/admin/agents/1" },
  { name: "delete an agent", method: "delete", path: "/api/admin/agents/1" },
  { name: "list the accounts", method: "get", path: "/api/admin/accounts" },
  { name: "change an account", method: "put", path: "/api/admin/accounts/2" },
  { name: "delete an account", method: "delete", path: "/api/admin/accounts/2" },
]

const send = (route: Route, userId?: number, claimedRole?: string) => {
  const req = request(app)[route.method](route.path)
  if (userId !== undefined) req.set("Cookie", as(userId, claimedRole))
  return route.method === "post" || route.method === "put" ? req.send({ name: "Changed Name", status: "DISABLED" }) : req
}

describe.each(ROUTES)("admin routes: $name", (route) => {
  it("answers 401 without a login, and changes nothing", async () => {
    const before = snapshot()

    const res = await send(route)

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ message: AUTH_ERROR_NOT_AUTHENTICATED })
    expect(snapshot()).toBe(before)
  })

  it("answers 401 for a token that is not valid, and changes nothing", async () => {
    const before = snapshot()

    const res = await request(app)[route.method](route.path).set("Cookie", `${AUTH_COOKIE_NAME}=not-a-token`)

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ message: AUTH_ERROR_INVALID_SESSION })
    expect(snapshot()).toBe(before)
  })

  it.each([
    ["a USER account", ALICE],
    ["an AGENT account", DAVE],
  ])("answers 403 for %s, and changes nothing", async (_label, userId) => {
    const before = snapshot()

    const res = await send(route, userId)

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ message: "Insufficient permissions." })
    expect(snapshot()).toBe(before)
  })

  it("does not trust the role in the token: a USER whose token says ADMIN is still refused", async () => {
    const before = snapshot()

    const res = await send(route, ALICE, "ADMIN")

    expect(res.status).toBe(403)
    expect(snapshot()).toBe(before)
  })

  it("lets an ADMIN through the role check", async () => {
    const res = await send(route, ADMIN)

    expect([401, 403]).not.toContain(res.status)
  })
})

describe("creating an agent", () => {
  it("creates the account and the profile in an agency that exists: 201, and no password anywhere in the answer", async () => {
    const res = await post("/api/admin/agents", agentBody())

    expect(res.status).toBe(201)
    expect(res.body).toEqual({
      user: {
        user_id: expect.any(Number),
        name: "New Agent",
        email: "new.agent@example.com",
        phone: null,
        role: "AGENT",
        status: "ACTIVE",
        created_at: NOW.toISOString(),
        updated_at: NOW.toISOString(),
      },
      agentProfile: {
        agentId: expect.any(Number),
        licenseNumber: "LIC-900",
        agency: { agencyId: 1, name: "Riverside Realty", suburb: "Brisbane", state: "QLD", postcode: "4000" },
      },
      agencyCreated: false,
    })
    expect(walk(res.body).keys.filter((key) => /password|hash/i.test(key))).toEqual([])
    const stored = users.find((item) => item.email === "new.agent@example.com") as StoredUser
    expect(profiles.find((item) => item.user_id === stored.user_id)?.agency_id).toBe(1)
  })

  it("stores a hash of the password, never the password", async () => {
    await post("/api/admin/agents", agentBody())

    const stored = users.find((item) => item.email === "new.agent@example.com") as StoredUser
    expect(stored.password_hash).not.toBe(PASSWORD)
    expect(await bcrypt.compare(PASSWORD, stored.password_hash)).toBe(true)
  })

  it("makes an agent who can log in with that e-mail and password, and who is still not an admin", async () => {
    await post("/api/admin/agents", agentBody())

    const logged = await login("new.agent@example.com")
    const who = await whoAmI(cookieOf(logged))
    const refused = await request(app).get("/api/admin/accounts").set("Cookie", cookieOf(logged))

    expect(logged.status).toBe(200)
    expect(who.status).toBe(200)
    expect(who.body.user).toMatchObject({ email: "new.agent@example.com", role: "AGENT", status: "ACTIVE" })
    expect(refused.status).toBe(403)
  })

  it("writes the e-mail the way login reads it (no spaces, small letters) and trims the texts", async () => {
    const res = await post("/api/admin/agents", agentBody({ name: "  New Agent  ", email: "  New.Agent@Example.COM ", licenseNumber: " LIC-900 " }))

    expect(res.status).toBe(201)
    expect(res.body.user).toMatchObject({ name: "New Agent", email: "new.agent@example.com" })
    expect(res.body.agentProfile.licenseNumber).toBe("LIC-900")
    expect((await login("NEW.AGENT@example.com")).status).toBe(200)
  })

  it("drops what is not listed: a role, a status or an id in the body change nothing", async () => {
    const res = await post("/api/admin/agents", agentBody({ role: "ADMIN", status: "DISABLED", userId: ADMIN, is_deleted: true }))

    expect(res.status).toBe(201)
    expect(res.body.user).toMatchObject({ role: "AGENT", status: "ACTIVE" })
    expect(res.body.user.user_id).not.toBe(ADMIN)
    expect(userOf(ADMIN).role).toBe("ADMIN")
  })

  it("makes a new agency when it is given, with the state in capitals and nothing else invented", async () => {
    const res = await post(
      "/api/admin/agents",
      agentBody({
        agencyId: undefined,
        agency: newAgency({ state: "wa", phone: "+61 8 1234 5678", email: "office@sunrise.example.com", website: "https://sunrise.example.com" }),
      }),
    )

    expect(res.status).toBe(201)
    expect(res.body.agencyCreated).toBe(true)
    expect(res.body.agentProfile.agency).toEqual({ agencyId: expect.any(Number), name: "Sunrise Realty", suburb: "Perth", state: "WA", postcode: "6000" })
    expect(agencies).toHaveLength(4)
    expect(agencies[3]).toMatchObject({ address: null, phone: "+61 8 1234 5678", website: "https://sunrise.example.com" })
  })

  it("does not make an agency twice: the same name in the same postcode (capitals and spacing do not matter) is used", async () => {
    const res = await post(
      "/api/admin/agents",
      agentBody({ agencyId: undefined, agency: newAgency({ name: "  riverside   REALTY ", suburb: "Brisbane", state: "QLD", postcode: "4000" }) }),
    )

    expect(res.status).toBe(201)
    expect(res.body.agencyCreated).toBe(false)
    expect(res.body.agentProfile.agency.agencyId).toBe(1)
    expect(agencies).toHaveLength(3)
  })

  it("makes a new agency when the name is the same but the postcode is not", async () => {
    const res = await post(
      "/api/admin/agents",
      agentBody({ agencyId: undefined, agency: newAgency({ name: "Riverside Realty", suburb: "Cairns", state: "QLD", postcode: "4870" }) }),
    )

    expect(res.status).toBe(201)
    expect(res.body.agencyCreated).toBe(true)
    expect(agencies).toHaveLength(4)
  })

  it.each([
    ["both an agency id and a new agency", { agency: newAgency() }],
    ["neither an agency id nor a new agency", { agencyId: undefined }],
  ])("answers 400 for %s, and stores nothing", async (_label, overrides) => {
    const before = snapshot()

    const res = await post("/api/admin/agents", agentBody(overrides))

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ message: VALIDATION_ERROR_MESSAGE, errors: { agencyId: [ADMIN_ERROR_AGENCY_CHOICE] } })
    expect(snapshot()).toBe(before)
  })

  it("answers 404 for an agency that does not exist, and no account is left behind", async () => {
    const before = snapshot()

    const res = await post("/api/admin/agents", agentBody({ agencyId: 999 }))

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ message: ADMIN_ERROR_AGENCY_NOT_FOUND })
    expect(snapshot()).toBe(before)
  })

  it.each([
    ["an e-mail that is registered", "dave@example.com"],
    ["the same e-mail in capitals", "DAVE@EXAMPLE.COM"],
    ["the e-mail of a deleted account", "dora@example.com"],
    ["the e-mail of an admin", "ada@example.com"],
  ])("answers 409 for %s, and stores nothing", async (_label, email) => {
    const before = snapshot()

    const res = await post("/api/admin/agents", agentBody({ email }))

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ message: ADMIN_ERROR_EMAIL_TAKEN })
    expect(snapshot()).toBe(before)
  })

  it("answers 409 when the e-mail is taken between the look and the write: the database refuses it, and nothing is left behind", async () => {
    lookupIsBlind = true
    const before = snapshot()

    const res = await post("/api/admin/agents", agentBody({ email: "dave@example.com", agencyId: undefined, agency: newAgency() }))

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ message: ADMIN_ERROR_EMAIL_TAKEN })
    // Not even the new agency that was going to be made
    expect(snapshot()).toBe(before)
  })

  it("makes one account when the same e-mail is sent twice at once: 201 and 409", async () => {
    const results = await Promise.all([post("/api/admin/agents", agentBody()), post("/api/admin/agents", agentBody())])

    expect(results.map((res) => res.status).sort()).toEqual([201, 409])
    expect(users.filter((item) => item.email === "new.agent@example.com")).toHaveLength(1)
    expect(profiles.filter((item) => item.license_number === "LIC-900")).toHaveLength(1)
  })

  it.each([
    ["no name", { name: undefined }, "name"],
    ["a blank name", { name: "   " }, "name"],
    ["an e-mail that is not one", { email: "not-an-email" }, "email"],
    ["a password that is too short", { password: "short" }, "password"],
    ["no license number", { licenseNumber: undefined }, "licenseNumber"],
    ["an agency id of 0", { agencyId: 0 }, "agencyId"],
    ["an agency id that is not whole", { agencyId: 1.5 }, "agencyId"],
    ["an agency id that is text", { agencyId: "1" }, "agencyId"],
    ["a new agency with an unknown state", { agencyId: undefined, agency: newAgency({ state: "XX" }) }, "agency"],
    ["a new agency with a postcode of 3 digits", { agencyId: undefined, agency: newAgency({ postcode: "123" }) }, "agency"],
    ["a new agency with a website that is not https", { agencyId: undefined, agency: newAgency({ website: "http://sunrise.example.com" }) }, "agency"],
    ["a new agency with no suburb", { agencyId: undefined, agency: newAgency({ suburb: undefined }) }, "agency"],
  ])("answers 400 for %s, and stores nothing", async (_label, overrides, field) => {
    const before = snapshot()

    const res = await post("/api/admin/agents", agentBody(overrides))

    expect(res.status).toBe(400)
    expect(res.body.message).toBe(VALIDATION_ERROR_MESSAGE)
    expect(Object.keys(res.body.errors)).toEqual([field])
    expect(snapshot()).toBe(before)
  })

  it("answers 400 when there is no JSON body at all, and stores nothing", async () => {
    const before = snapshot()

    const res = await request(app).post("/api/admin/agents").set("Cookie", as(ADMIN))

    expect(res.status).toBe(400)
    expect(snapshot()).toBe(before)
  })

  it("shows the new agent in the list of accounts and in the count of the agency", async () => {
    await post("/api/admin/agents", agentBody())

    const accounts = await get("/api/admin/accounts?role=agent&pageSize=1")
    const list = await get("/api/admin/agencies")

    expect(accounts.body.accounts[0]).toMatchObject({ email: "new.agent@example.com", role: "AGENT", agentId: expect.any(Number), agency: { agencyId: 1, name: "Riverside Realty" } })
    expect(list.body.agencies.find((item: { agencyId: number }) => item.agencyId === 1).agentCount).toBe(2)
  })
})

describe("listing the agencies", () => {
  it("lists them by name with the number of agents that are not deleted, and nothing else", async () => {
    const res = await get("/api/admin/agencies")

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      agencies: [
        { agencyId: 3, name: "Empty Agency", suburb: "Melbourne", state: "VIC", postcode: "3000", agentCount: 0 },
        { agencyId: 2, name: "Harbour Homes", suburb: "Sydney", state: "NSW", postcode: "2000", agentCount: 1 },
        // Dave and the deleted Hank belong to it: only Dave is counted
        { agencyId: 1, name: "Riverside Realty", suburb: "Brisbane", state: "QLD", postcode: "4000", agentCount: 1 },
      ],
      total: 3,
      page: 1,
      pageSize: 20,
    })
  })

  it.each([["har"], ["HARBOUR"], ["  harbour  "]])("finds an agency by a part of its name (%j)", async (q) => {
    const res = await get(`/api/admin/agencies?q=${encodeURIComponent(q)}`)

    expect(res.body.agencies.map((item: { name: string }) => item.name)).toEqual(["Harbour Homes"])
    expect(res.body.total).toBe(1)
  })

  it("pages the list", async () => {
    const second = await get("/api/admin/agencies?page=2&pageSize=2")
    const beyond = await get("/api/admin/agencies?page=3&pageSize=2")

    expect(second.body).toMatchObject({ total: 3, page: 2, pageSize: 2 })
    expect(second.body.agencies.map((item: { name: string }) => item.name)).toEqual(["Riverside Realty"])
    expect(beyond.body.agencies).toEqual([])
  })

  it.each([["?page=0"], ["?page=abc"], ["?pageSize=0"], ["?pageSize=51"], ["?q="]])("answers 400 for %s", async (query) => {
    const res = await get(`/api/admin/agencies${query}`)

    expect(res.status).toBe(400)
    expect(res.body.message).toBe(VALIDATION_ERROR_MESSAGE)
  })

  it("names the page size in the message of a page size that is too big", async () => {
    const res = await get("/api/admin/agencies?pageSize=51")

    expect(res.body.errors).toEqual({ pageSize: [AGENCY_ERROR_PAGE_SIZE] })
  })
})

describe("listing the accounts", () => {
  it("lists the accounts of users and agents, newest first, and never an admin or a deleted account", async () => {
    const res = await get("/api/admin/accounts")

    expect(res.status).toBe(200)
    expect(ids(res.body.accounts)).toEqual([GUS, CARL, ERIN, DAVE, BOB, ALICE])
    expect(res.body).toMatchObject({ total: 6, page: 1, pageSize: 20 })
  })

  it("gives an account only the agreed fields, and an agent the id of the profile and the agency", async () => {
    const res = await get("/api/admin/accounts")
    const byId = (id: number) => res.body.accounts.find((item: { userId: number }) => item.userId === id)

    for (const account of res.body.accounts) {
      expect(sorted(account)).toEqual(["agency", "agentId", "createdAt", "email", "name", "phone", "role", "status", "userId"])
    }
    expect(byId(ALICE)).toMatchObject({ role: "USER", phone: "0400 000 001", agentId: null, agency: null })
    expect(byId(DAVE)).toMatchObject({ role: "AGENT", agentId: 1, agency: { agencyId: 1, name: "Riverside Realty" } })
    // An agent account that has no profile yet
    expect(byId(GUS)).toMatchObject({ role: "AGENT", agentId: null, agency: null })
  })

  it("lets nothing of the password out, although the rows that the query brings back carry the hash", async () => {
    const res = await get("/api/admin/accounts")
    const { keys, texts } = walk(res.body)

    expect(keys.filter((key) => /password|hash/i.test(key))).toEqual([])
    expect(texts).not.toContain(PASSWORD_HASH)
  })

  it.each([
    ["the role (in small letters)", "?role=agent", [GUS, ERIN, DAVE]],
    ["the role USER", "?role=USER", [CARL, BOB, ALICE]],
    ["the status (in small letters)", "?status=disabled", [CARL]],
    ["the role and the status", "?role=user&status=active", [BOB, ALICE]],
  ])("filters by %s", async (_label, query, expected) => {
    const res = await get(`/api/admin/accounts${query}`)

    expect(ids(res.body.accounts)).toEqual(expected)
    expect(res.body.total).toBe(expected.length)
  })

  it.each([
    ["a part of the name", "walker", [ALICE]],
    ["a part of the name, in capitals and with extra spaces", "  ALICE   walker ", [ALICE]],
    ["a part of the e-mail", "bob@", [BOB]],
    ["a part that every e-mail has", "example.com", [GUS, CARL, ERIN, DAVE, BOB, ALICE]],
    ["something nobody has", "nobody-has-this", []],
  ])("searches by %s", async (_label, q, expected) => {
    const res = await get(`/api/admin/accounts?q=${encodeURIComponent(q)}`)

    expect(ids(res.body.accounts)).toEqual(expected)
    expect(res.body.total).toBe(expected.length)
  })

  it("does not find an admin or a deleted account by a search", async () => {
    expect((await get("/api/admin/accounts?q=ada")).body.accounts).toEqual([])
    expect((await get("/api/admin/accounts?q=dora")).body.accounts).toEqual([])
  })

  it("pages the list and keeps the total", async () => {
    const second = await get("/api/admin/accounts?page=2&pageSize=2")
    const beyond = await get("/api/admin/accounts?page=4&pageSize=2")

    expect(ids(second.body.accounts)).toEqual([ERIN, DAVE])
    expect(second.body).toMatchObject({ total: 6, page: 2, pageSize: 2 })
    expect(beyond.body.accounts).toEqual([])
  })

  it.each([
    ["a role that does not exist", "?role=ADMIN", "role"],
    ["a role that is nonsense", "?role=boss", "role"],
    ["a status that does not exist", "?status=DELETED", "status"],
    ["page 0", "?page=0", "page"],
    ["a page size of 51", "?pageSize=51", "pageSize"],
    ["an empty search", "?q=", "q"],
  ])("answers 400 for %s", async (_label, query, field) => {
    const res = await get(`/api/admin/accounts${query}`)

    expect(res.status).toBe(400)
    expect(res.body.message).toBe(VALIDATION_ERROR_MESSAGE)
    expect(Object.keys(res.body.errors)).toEqual([field])
  })

  it("names the roles that can be asked for", async () => {
    const res = await get("/api/admin/accounts?role=ADMIN")

    expect(res.body.errors).toEqual({ role: [ACCOUNT_ERROR_ROLE] })
  })
})

describe("changing an account", () => {
  it("disables an account: 200, and the answer says DISABLED", async () => {
    const res = await put(`/api/admin/accounts/${ALICE}`, { status: "disabled" })

    expect(res.status).toBe(200)
    expect(sorted(res.body)).toEqual(["account"])
    expect(res.body.account).toMatchObject({ userId: ALICE, status: "DISABLED", name: "Alice Walker", email: "alice@example.com" })
    expect(userOf(ALICE).status).toBe("DISABLED")
  })

  it("stops a session that was started before: the token of a disabled account is refused at once, and so is a new login", async () => {
    const logged = await login("alice@example.com")
    const cookie = cookieOf(logged)
    expect((await whoAmI(cookie)).status).toBe(200)

    await put(`/api/admin/accounts/${ALICE}`, { status: "DISABLED" })

    const old = await whoAmI(cookie)
    const again = await login("alice@example.com")
    expect(old.status).toBe(401)
    expect(old.body).toEqual({ message: AUTH_ERROR_INVALID_SESSION })
    expect(again.status).toBe(403)
    expect(again.body).toEqual({ message: AUTH_ERROR_ACCOUNT_DISABLED })
  })

  it("enables a disabled account again: it can log in", async () => {
    expect((await login("carl@example.com")).status).toBe(403)

    const res = await put(`/api/admin/accounts/${CARL}`, { status: "ACTIVE" })
    const logged = await login("carl@example.com")

    expect(res.body.account.status).toBe("ACTIVE")
    expect(logged.status).toBe(200)
    expect((await whoAmI(cookieOf(logged))).status).toBe(200)
  })

  it("changes the name, the phone and the e-mail, writes the e-mail the way login reads it, and the account can log in with it", async () => {
    const res = await put(`/api/admin/accounts/${ALICE}`, { name: "  Alice W  ", phone: "+61 400 000 111", email: "  Alice.New@Example.com " })

    expect(res.status).toBe(200)
    expect(res.body.account).toMatchObject({ name: "Alice W", phone: "+61 400 000 111", email: "alice.new@example.com" })
    expect((await login("alice.new@example.com")).status).toBe(200)
    expect((await login("alice@example.com")).status).toBe(401)
  })

  it.each([[null], [""]])("empties the phone with %j", async (phone) => {
    const res = await put(`/api/admin/accounts/${ALICE}`, { phone })

    expect(res.status).toBe(200)
    expect(res.body.account.phone).toBeNull()
  })

  it("writes only what is given", async () => {
    const before = { ...userOf(ALICE) }

    await put(`/api/admin/accounts/${ALICE}`, { name: "Alice Only Name" })

    expect(userOf(ALICE)).toMatchObject({
      name: "Alice Only Name",
      email: before.email,
      phone: before.phone,
      status: before.status,
      role: before.role,
      password_hash: before.password_hash,
    })
  })

  it("lets an account keep its own e-mail when it is sent again (in capitals) with another change", async () => {
    const res = await put(`/api/admin/accounts/${ALICE}`, { email: "ALICE@example.com", name: "Alice Again" })

    expect(res.status).toBe(200)
    expect(res.body.account).toMatchObject({ email: "alice@example.com", name: "Alice Again" })
  })

  it.each([
    ["an e-mail of another account", "bob@example.com"],
    ["an e-mail of another account in capitals", "BOB@EXAMPLE.COM"],
    ["the e-mail of a deleted account", "dora@example.com"],
    ["the e-mail of an admin", "ada@example.com"],
  ])("answers 409 for %s, and changes nothing, not even the name that came with it", async (_label, email) => {
    const before = snapshot()

    const res = await put(`/api/admin/accounts/${ALICE}`, { email, name: "Should Not Be Written" })

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ message: ADMIN_ERROR_EMAIL_TAKEN })
    expect(snapshot()).toBe(before)
  })

  it("can neither change the role nor the password, nor mark an account as deleted: what is not listed is dropped", async () => {
    const before = { ...userOf(ALICE) }

    const res = await put(`/api/admin/accounts/${ALICE}`, { name: "Alice Safe", role: "ADMIN", password: "hacked-password-1", password_hash: "x", is_deleted: true, userId: ADMIN })

    expect(res.status).toBe(200)
    expect(res.body.account).toMatchObject({ userId: ALICE, role: "USER", name: "Alice Safe" })
    expect(userOf(ALICE)).toMatchObject({ role: "USER", password_hash: before.password_hash, is_deleted: false })
    expect((await login("alice@example.com")).status).toBe(200)
  })

  it.each([[{}], [{ role: "ADMIN" }], [{ password: "hacked-password-1" }]])("answers 400 for a body that changes nothing (%j)", async (body) => {
    const before = snapshot()

    const res = await put(`/api/admin/accounts/${ALICE}`, body)

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ message: VALIDATION_ERROR_MESSAGE, errors: { [ADMIN_UPDATE_EMPTY_PATH]: [ADMIN_UPDATE_ERROR_EMPTY] } })
    expect(snapshot()).toBe(before)
  })

  it.each([
    ["a status that does not exist", { status: "BANNED" }, "status"],
    ["a status that is not text", { status: 1 }, "status"],
    ["an e-mail that is not one", { email: "not-an-email" }, "email"],
    ["a blank name", { name: "   " }, "name"],
    ["a phone with letters", { phone: "call me" }, "phone"],
  ])("answers 400 for %s, and changes nothing", async (_label, body, field) => {
    const before = snapshot()

    const res = await put(`/api/admin/accounts/${ALICE}`, body)

    expect(res.status).toBe(400)
    expect(Object.keys(res.body.errors)).toEqual([field])
    expect(snapshot()).toBe(before)
  })

  it("names the two statuses that can be set", async () => {
    const res = await put(`/api/admin/accounts/${ALICE}`, { status: "BANNED" })

    expect(res.body.errors).toEqual({ status: [ACCOUNT_ERROR_STATUS] })
  })

  it("answers 400 when there is no JSON body at all", async () => {
    const before = snapshot()

    const res = await request(app).put(`/api/admin/accounts/${ALICE}`).set("Cookie", as(ADMIN))

    expect(res.status).toBe(400)
    expect(snapshot()).toBe(before)
  })

  it.each([["0"], ["-1"], ["abc"], ["1.5"], ["01"], ["99999999999"]])("answers 400 for the id %j", async (id) => {
    const res = await put(`/api/admin/accounts/${id}`, { name: "Whoever" })

    expect(res.status).toBe(400)
    expect(res.body.errors).toEqual({ id: [ACCOUNT_ERROR_ID] })
  })

  it("answers the same 404 for an account that does not exist and for one that was deleted", async () => {
    const before = snapshot()

    const missing = await put("/api/admin/accounts/999", { name: "Whoever" })
    const deleted = await put(`/api/admin/accounts/${DORA}`, { name: "Whoever" })

    expect(missing.status).toBe(404)
    expect(missing.body).toEqual({ message: USER_ERROR_NOT_FOUND })
    expect(deleted.status).toBe(missing.status)
    expect(deleted.body).toEqual(missing.body)
    expect(snapshot()).toBe(before)
  })

  it("answers 403 for an admin, whoever asks, and changes nothing: an admin cannot be disabled or renamed, not even by themselves", async () => {
    const before = snapshot()

    const res = await put(`/api/admin/accounts/${ADMIN}`, { status: "DISABLED", name: "Hacked Admin" })

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ message: USER_ERROR_ADMIN_PROTECTED })
    expect(snapshot()).toBe(before)
  })

  it("answers an agent account with the id of the profile and the agency, and a user account with nulls", async () => {
    const agent = await put(`/api/admin/accounts/${DAVE}`, { phone: "0400 222 333" })
    const plain = await put(`/api/admin/accounts/${BOB}`, { phone: "0400 222 444" })

    expect(agent.body.account).toMatchObject({ role: "AGENT", agentId: 1, agency: { agencyId: 1, name: "Riverside Realty" } })
    expect(plain.body.account).toMatchObject({ role: "USER", agentId: null, agency: null })
    expect(sorted(agent.body.account)).toEqual(["agency", "agentId", "createdAt", "email", "name", "phone", "role", "status", "userId"])
  })

  it("lets nothing of the password out", async () => {
    const res = await put(`/api/admin/accounts/${ALICE}`, { name: "Alice Private" })
    const { keys, texts } = walk(res.body)

    expect(keys.filter((key) => /password|hash/i.test(key))).toEqual([])
    expect(texts).not.toContain(PASSWORD_HASH)
  })

  it("shows in the list at once: a disabled account is found by the filter and an account that was renamed by its new name", async () => {
    await put(`/api/admin/accounts/${BOB}`, { status: "DISABLED", name: "Robert Stone" })

    const disabled = await get("/api/admin/accounts?status=DISABLED")
    const found = await get("/api/admin/accounts?q=robert")

    expect(ids(disabled.body.accounts)).toEqual([CARL, BOB])
    expect(ids(found.body.accounts)).toEqual([BOB])
  })
})

describe("reading an agent", () => {
  it("answers the whole profile and the account behind it, with the agreed fields only", async () => {
    const res = await get("/api/admin/agents/1")

    expect(res.status).toBe(200)
    expect(sorted(res.body)).toEqual(["agent"])
    expect(sorted(res.body.agent)).toEqual(
      ["agency", "agentId", "bio", "contactEmail", "createdAt", "email", "licenseNumber", "name", "phone", "profileImage", "published", "serviceAreas", "status", "updatedAt", "userId", "website"].sort(),
    )
    expect(res.body.agent).toMatchObject({
      agentId: 1,
      userId: DAVE,
      name: "Dave Agent",
      email: "dave@example.com",
      status: "ACTIVE",
      licenseNumber: "LIC-001",
      contactEmail: "dave.contact@example.com",
      published: true,
      serviceAreas: ["Brisbane", "4000"],
      agency: { agencyId: 1, name: "Riverside Realty", suburb: "Brisbane", state: "QLD", postcode: "4000" },
    })
    expect(sorted(res.body.agent.agency)).toEqual(["address", "agencyId", "email", "name", "phone", "postcode", "state", "suburb", "website"])
  })

  it("lets nothing of the password out, although the row that the query brings back carries the hash", async () => {
    const res = await get("/api/admin/agents/1")
    const { keys, texts } = walk(res.body)

    expect(keys.filter((key) => /password|hash/i.test(key))).toEqual([])
    expect(texts).not.toContain(PASSWORD_HASH)
  })

  it("shows a disabled agent, with the status", async () => {
    await put(`/api/admin/accounts/${DAVE}`, { status: "DISABLED" })

    const res = await get("/api/admin/agents/1")

    expect(res.status).toBe(200)
    expect(res.body.agent.status).toBe("DISABLED")
  })

  it("answers the same 404 for an agent that does not exist, one that was deleted and an id that is the id of an account", async () => {
    const missing = await get("/api/admin/agents/999")
    const deleted = await get("/api/admin/agents/3")
    const accountId = await get(`/api/admin/agents/${DAVE}`)

    expect(missing.status).toBe(404)
    expect(missing.body).toEqual({ message: AGENT_ERROR_NOT_FOUND })
    expect(deleted.body).toEqual(missing.body)
    // Agent 4 does not exist: the id of the account of Dave is not the id of his profile
    expect(accountId.status).toBe(404)
  })

  it.each([["0"], ["-1"], ["abc"], ["1.5"]])("answers 400 for the id %j", async (id) => {
    const res = await get(`/api/admin/agents/${id}`)

    expect(res.status).toBe(400)
    expect(res.body.errors).toEqual({ id: [AGENT_ERROR_ID] })
  })
})

describe("changing an agent", () => {
  it("changes the account and the profile together, and answers the agent as it is afterwards", async () => {
    const res = await put("/api/admin/agents/1", {
      name: "Dave Updated",
      phone: "0400 111 222",
      licenseNumber: "LIC-777",
      bio: "A new bio.",
      published: false,
      website: null,
      contactEmail: "Contact@Dave.example.com",
    })

    expect(res.status).toBe(200)
    expect(res.body.agent).toMatchObject({
      agentId: 1,
      name: "Dave Updated",
      phone: "0400 111 222",
      licenseNumber: "LIC-777",
      bio: "A new bio.",
      published: false,
      website: null,
      contactEmail: "contact@dave.example.com",
      email: "dave@example.com",
      agency: { agencyId: 1 },
    })
    expect(userOf(DAVE).name).toBe("Dave Updated")
    expect((await get("/api/admin/agents/1")).body.agent.name).toBe("Dave Updated")
  })

  it("writes only what is given", async () => {
    const before = { ...(profiles[0] as StoredProfile) }

    await put("/api/admin/agents/1", { bio: "Only the bio" })

    expect(profiles[0]).toMatchObject({ bio: "Only the bio", license_number: before.license_number, website: before.website, published: before.published, agency_id: 1 })
    expect(userOf(DAVE).name).toBe("Dave Agent")
  })

  it("replaces the service areas, without an area that is there twice, and empties them with a list with nothing in it", async () => {
    const replaced = await put("/api/admin/agents/1", { serviceAreas: ["Sydney", "sydney  ", "2000"] })
    const emptied = await put("/api/admin/agents/1", { serviceAreas: [] })

    expect(replaced.body.agent.serviceAreas).toEqual(["Sydney", "2000"])
    expect(emptied.body.agent.serviceAreas).toEqual([])
    expect(areas.filter((item) => item.agent_id === 1)).toEqual([])
  })

  it.each([
    ["an area that is neither a suburb nor a postcode", ["x"]],
    ["an area that is not text", [1]],
    ["more than 20 areas", Array.from({ length: 21 }, (_item, index) => `Suburb${String.fromCharCode(97 + (index % 26))}${String.fromCharCode(97 + Math.floor(index / 26))}`)],
  ])("answers 400 for %s, and keeps the areas that it had", async (_label, serviceAreas) => {
    const before = snapshot()

    const res = await put("/api/admin/agents/1", { serviceAreas })

    expect(res.status).toBe(400)
    expect(res.body.errors).toEqual({ serviceAreas: [AGENT_PROFILE_ERROR_AREAS] })
    expect(snapshot()).toBe(before)
  })

  it("moves the agent to another agency that exists, and to a new one", async () => {
    const moved = await put("/api/admin/agents/1", { agencyId: 2 })
    const made = await put("/api/admin/agents/1", { agency: newAgency() })

    expect(moved.body.agent.agency).toMatchObject({ agencyId: 2, name: "Harbour Homes" })
    expect(made.body.agent.agency).toMatchObject({ name: "Sunrise Realty", state: "WA", postcode: "6000" })
    expect(agencies).toHaveLength(4)
  })

  it("does not make an agency twice here either: the same name in the same postcode is used", async () => {
    const res = await put("/api/admin/agents/1", { agency: newAgency({ name: " harbour  HOMES", suburb: "Sydney", state: "NSW", postcode: "2000" }) })

    expect(res.body.agent.agency.agencyId).toBe(2)
    expect(agencies).toHaveLength(3)
  })

  it("answers 404 for an agency that does not exist, and writes nothing, not even the name that came with it", async () => {
    const before = snapshot()

    const res = await put("/api/admin/agents/1", { agencyId: 999, name: "Should Not Be Written" })

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ message: ADMIN_ERROR_AGENCY_NOT_FOUND })
    expect(snapshot()).toBe(before)
  })

  it("answers 400 for an agency id together with a new agency", async () => {
    const before = snapshot()

    const res = await put("/api/admin/agents/1", { agencyId: 2, agency: newAgency() })

    expect(res.status).toBe(400)
    expect(res.body.errors).toEqual({ agencyId: [AGENT_PROFILE_ERROR_AGENCY_BOTH] })
    expect(snapshot()).toBe(before)
  })

  it("answers 409 for the e-mail of another account, and writes nothing", async () => {
    const before = snapshot()

    const res = await put("/api/admin/agents/1", { email: "ERIN@example.com", bio: "Should Not Be Written" })

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ message: ADMIN_ERROR_EMAIL_TAKEN })
    expect(snapshot()).toBe(before)
  })

  it("lets the agent keep their own e-mail, and change it to a new one that can then be used to log in", async () => {
    const same = await put("/api/admin/agents/1", { email: "DAVE@example.com", bio: "Same e-mail" })
    const changed = await put("/api/admin/agents/1", { email: "dave.new@example.com" })

    expect(same.status).toBe(200)
    expect(changed.body.agent.email).toBe("dave.new@example.com")
    expect((await login("dave.new@example.com")).status).toBe(200)
  })

  it("disables an agent through the change of the agent: the token stops working and the login is refused", async () => {
    const cookie = cookieOf(await login("dave@example.com"))

    const res = await put("/api/admin/agents/1", { status: "disabled" })

    expect(res.body.agent.status).toBe("DISABLED")
    expect((await whoAmI(cookie)).status).toBe(401)
    expect((await login("dave@example.com")).body).toEqual({ message: AUTH_ERROR_ACCOUNT_DISABLED })
  })

  it("can neither change the role nor the password: what is not listed is dropped", async () => {
    const before = { ...userOf(DAVE) }

    const res = await put("/api/admin/agents/1", { bio: "Safe", role: "ADMIN", password: "hacked-password-1", userId: ADMIN, agentId: 2 })

    expect(res.status).toBe(200)
    expect(res.body.agent).toMatchObject({ agentId: 1, userId: DAVE })
    expect(userOf(DAVE)).toMatchObject({ role: "AGENT", password_hash: before.password_hash })
  })

  it.each([[{}], [{ role: "ADMIN" }]])("answers 400 for a body that changes nothing (%j)", async (body) => {
    const res = await put("/api/admin/agents/1", body)

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ message: VALIDATION_ERROR_MESSAGE, errors: { [ADMIN_UPDATE_EMPTY_PATH]: [ADMIN_UPDATE_ERROR_EMPTY] } })
  })

  it.each([
    ["a status that does not exist", { status: "BANNED" }, "status"],
    ["a website that is not a link", { website: "dave.example.com" }, "website"],
    ["a contact e-mail that is not one", { contactEmail: "nope" }, "contactEmail"],
    ["published that is not true or false", { published: "yes" }, "published"],
    ["a blank license number", { licenseNumber: "  " }, "licenseNumber"],
  ])("answers 400 for %s, and changes nothing", async (_label, body, field) => {
    const before = snapshot()

    const res = await put("/api/admin/agents/1", body)

    expect(res.status).toBe(400)
    expect(Object.keys(res.body.errors)).toEqual([field])
    expect(snapshot()).toBe(before)
  })

  it("answers the same 404 for an agent that does not exist, one that was deleted and an account that is no agent, and writes nothing", async () => {
    const before = snapshot()

    const missing = await put("/api/admin/agents/999", { bio: "x" })
    const deleted = await put("/api/admin/agents/3", { bio: "x" })
    const noProfile = await put(`/api/admin/agents/${GUS}`, { bio: "x" })

    expect(missing.status).toBe(404)
    expect(missing.body).toEqual({ message: AGENT_ERROR_NOT_FOUND })
    expect(deleted.body).toEqual(missing.body)
    expect(noProfile.body).toEqual(missing.body)
    expect(snapshot()).toBe(before)
  })

  it("answers 400 for an id that is not valid", async () => {
    const res = await put("/api/admin/agents/abc", { bio: "x" })

    expect(res.status).toBe(400)
    expect(res.body.errors).toEqual({ id: [AGENT_ERROR_ID] })
  })
})

describe("deleting an agent", () => {
  it("deletes the account the way every account is deleted: 204, the account is only marked, and nothing else is touched", async () => {
    const res = await del("/api/admin/agents/1")

    expect(res.status).toBe(204)
    expect(res.body).toEqual({})
    expect(userOf(DAVE)).toMatchObject({ is_deleted: true, deleted_at: NOW })
    expect(profiles.map((item) => item.agent_id)).toEqual([1, 2, 3])
    expect(areas).toHaveLength(2)
  })

  it("makes the agent disappear: not found, not in the list of accounts, not counted in the agency, and no way to log in", async () => {
    const cookie = cookieOf(await login("dave@example.com"))

    await del("/api/admin/agents/1")

    expect((await get("/api/admin/agents/1")).status).toBe(404)
    expect(ids((await get("/api/admin/accounts")).body.accounts)).not.toContain(DAVE)
    const agency = (await get("/api/admin/agencies")).body.agencies.find((item: { agencyId: number }) => item.agencyId === 1)
    expect(agency.agentCount).toBe(0)
    expect((await whoAmI(cookie)).status).toBe(401)
    const again = await login("dave@example.com")
    // The same answer as for a wrong password: nothing says that the account was deleted
    expect(again.status).toBe(401)
    expect(again.body).toEqual({ message: AUTH_ERROR_INVALID_CREDENTIALS })
  })

  it("keeps the e-mail of a deleted agent taken", async () => {
    await del("/api/admin/agents/1")

    const res = await post("/api/admin/agents", agentBody({ email: "dave@example.com" }))

    expect(res.status).toBe(409)
  })

  it("answers 404 when the agent is deleted a second time, and the same 404 as for an agent that was never there", async () => {
    await del("/api/admin/agents/1")

    const again = await del("/api/admin/agents/1")
    const never = await del("/api/admin/agents/999")

    expect(again.status).toBe(404)
    expect(again.body).toEqual({ message: AGENT_ERROR_NOT_FOUND })
    expect(never.body).toEqual(again.body)
  })

  it("deletes a disabled agent too", async () => {
    await put(`/api/admin/accounts/${DAVE}`, { status: "DISABLED" })

    const res = await del("/api/admin/agents/1")

    expect(res.status).toBe(204)
    expect(userOf(DAVE).is_deleted).toBe(true)
  })

  it("answers 404 for an agent that was deleted before, and for an account that is no agent, and changes nothing", async () => {
    const before = snapshot()

    const deleted = await del("/api/admin/agents/3")
    const noProfile = await del(`/api/admin/agents/${GUS}`)

    expect(deleted.status).toBe(404)
    expect(noProfile.status).toBe(404)
    expect(snapshot()).toBe(before)
  })

  it("deletes one agent when the same agent is deleted twice at once: 204 and 404 (the services cope with it; the database statement is not tested here)", async () => {
    const results = await Promise.all([del("/api/admin/agents/1"), del("/api/admin/agents/1")])

    expect(results.map((res) => res.status).sort()).toEqual([204, 404])
  })

  it("does not touch the other agents", async () => {
    await del("/api/admin/agents/1")

    expect((await get("/api/admin/agents/2")).status).toBe(200)
    expect(userOf(ERIN).is_deleted).toBe(false)
  })

  it.each([["0"], ["abc"], ["-5"]])("answers 400 for the id %j", async (id) => {
    const res = await del(`/api/admin/agents/${id}`)

    expect(res.status).toBe(400)
  })
})

describe("deleting an account", () => {
  it("deletes it: 204 with nothing in the body, the row stays and is marked as deleted", async () => {
    const res = await del(`/api/admin/accounts/${ALICE}`)

    expect(res.status).toBe(204)
    expect(res.body).toEqual({})
    expect(userOf(ALICE)).toMatchObject({ is_deleted: true, deleted_at: NOW })
  })

  it("makes the account disappear: not in the list (and the total goes down), the token is refused and the login fails like a wrong password", async () => {
    const cookie = cookieOf(await login("alice@example.com"))

    await del(`/api/admin/accounts/${ALICE}`)

    const list = await get("/api/admin/accounts")
    expect(ids(list.body.accounts)).not.toContain(ALICE)
    expect(list.body.total).toBe(5)
    expect((await whoAmI(cookie)).body).toEqual({ message: AUTH_ERROR_INVALID_SESSION })
    const again = await login("alice@example.com")
    expect(again.status).toBe(401)
    expect(again.body).toEqual({ message: AUTH_ERROR_INVALID_CREDENTIALS })
  })

  it("keeps the e-mail taken: it cannot be given to a new agent or to another account", async () => {
    await del(`/api/admin/accounts/${ALICE}`)

    expect((await post("/api/admin/agents", agentBody({ email: "alice@example.com" }))).status).toBe(409)
    expect((await put(`/api/admin/accounts/${BOB}`, { email: "alice@example.com" })).status).toBe(409)
  })

  it("answers 404 for a second delete, for an account that does not exist and for one that was deleted before: all the same", async () => {
    await del(`/api/admin/accounts/${ALICE}`)

    const again = await del(`/api/admin/accounts/${ALICE}`)
    const missing = await del("/api/admin/accounts/999")
    const before = await del(`/api/admin/accounts/${DORA}`)

    expect(again.status).toBe(404)
    expect(again.body).toEqual({ message: USER_ERROR_NOT_FOUND })
    expect(missing.body).toEqual(again.body)
    expect(before.body).toEqual(again.body)
  })

  it("answers 403 for an admin, and changes nothing: an admin cannot be deleted, not even by themselves", async () => {
    const before = snapshot()

    const res = await del(`/api/admin/accounts/${ADMIN}`)

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ message: USER_ERROR_ADMIN_PROTECTED })
    expect(snapshot()).toBe(before)
    // The admin can still work
    expect((await get("/api/admin/accounts")).status).toBe(200)
  })

  it("deletes one account when the same account is deleted twice at once: 204 and 404 (the services cope with it; the database statement is not tested here)", async () => {
    const results = await Promise.all([del(`/api/admin/accounts/${ALICE}`), del(`/api/admin/accounts/${ALICE}`)])

    expect(results.map((res) => res.status).sort()).toEqual([204, 404])
  })

  it("deletes an agent account from the list of accounts just like an agent: the agent is gone for the agent routes too", async () => {
    const res = await del(`/api/admin/accounts/${DAVE}`)

    expect(res.status).toBe(204)
    expect((await get("/api/admin/agents/1")).status).toBe(404)
    const agency = (await get("/api/admin/agencies")).body.agencies.find((item: { agencyId: number }) => item.agencyId === 1)
    expect(agency.agentCount).toBe(0)
  })

  it.each([["0"], ["-1"], ["abc"], ["1.5"]])("answers 400 for the id %j", async (id) => {
    const res = await del(`/api/admin/accounts/${id}`)

    expect(res.status).toBe(400)
    expect(res.body.errors).toEqual({ id: [ACCOUNT_ERROR_ID] })
  })

  it("does not touch the other accounts", async () => {
    await del(`/api/admin/accounts/${ALICE}`)

    expect(users.filter((item) => item.is_deleted).map((item) => item.user_id)).toEqual([ALICE, DORA, HANK])
  })
})

describe("what an answer tells", () => {
  it("lets nothing of a password out of any answer that shows an account", async () => {
    const answers = [
      await post("/api/admin/agents", agentBody()),
      await get("/api/admin/accounts"),
      await get("/api/admin/agents/1"),
      await put("/api/admin/agents/1", { bio: "x" }),
      await put(`/api/admin/accounts/${ALICE}`, { name: "Alice Q" }),
      await get("/api/admin/agencies"),
    ]

    for (const res of answers) {
      const { keys, texts } = walk(res.body)
      expect(keys.filter((key) => /password|hash|token/i.test(key))).toEqual([])
      expect(texts).not.toContain(PASSWORD_HASH)
      expect(JSON.stringify(res.body)).not.toContain(PASSWORD)
    }
  })

  it("answers an error with a message only, or with a message and the errors of the fields", async () => {
    const answers = [
      await get("/api/admin/agents/999"),
      await put("/api/admin/accounts/999", { name: "x" }),
      await del(`/api/admin/accounts/${ADMIN}`),
      await post("/api/admin/agents", agentBody({ email: "dave@example.com" })),
      await get("/api/admin/accounts", ALICE),
      await get("/api/admin/accounts"),
    ]

    expect(sorted(answers[0]!.body)).toEqual(["message"])
    expect(sorted(answers[1]!.body)).toEqual(["message"])
    expect(sorted(answers[2]!.body)).toEqual(["message"])
    expect(sorted(answers[3]!.body)).toEqual(["message"])
    expect(sorted(answers[4]!.body)).toEqual(["message"])
    expect(answers[5]!.status).toBe(200)
    const invalid = await get("/api/admin/accounts?page=0")
    expect(sorted(invalid.body)).toEqual(["errors", "message"])
  })
})
