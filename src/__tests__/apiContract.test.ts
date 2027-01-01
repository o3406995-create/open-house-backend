import { describe, it, expect, jest, beforeAll, beforeEach, afterAll } from "@jest/globals"
import { readdirSync, readFileSync } from "node:fs"
import type { Express } from "express"
import jwt from "jsonwebtoken"
import request from "supertest"
import { AUTH_COOKIE_NAME } from "../constants/auth.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import {
  ERROR_BODY_FIELD,
  ERROR_BODY_NOT_OBJECT,
  ERROR_BODY_TOO_LARGE,
  ERROR_INVALID_JSON,
  ERROR_ROUTE_NOT_FOUND,
} from "../constants/errors.js"

// The contract of the errors, on the real application (app.ts) with a fake database that counts every touch and fails: a bad request
// must be refused before the database is reached, and every refusal must be JSON that says what is wrong. Nothing here is a mock of
// the parts that are being tested: the parser of the body, the guards, the validators and the handlers of the errors are the real ones.
//
// BODY_ROUTES lists every route that reads a JSON body. A route like that has to be added to it, and it has to use requireJsonBody
// (the last test counts the uses of requireJsonBody in the route files and wants the same number as the table).
const SECRET = "api-contract-test-secret"
const USER_ID = 7

type Role = "USER" | "AGENT" | "ADMIN"
type Method = "get" | "post" | "put" | "patch" | "delete"

let dbCalls = 0
const reach = (): never => {
  dbCalls += 1
  throw new Error("the database was reached")
}
const fakePrisma = new Proxy({}, { get: () => new Proxy(reach, { get: () => reach }) })
const mockFindActiveById = jest.fn<(id: number) => Promise<{ user_id: number; role: string } | null>>()

let app: Express
const originalSecret = process.env.JWT_SECRET
const originalError = console.error

beforeAll(async () => {
  process.env.JWT_SECRET = SECRET
  console.error = () => undefined
  jest.doMock("../lib/prisma.js", () => ({ prisma: fakePrisma }))
  jest.doMock("../repositories/user.repository.js", () => ({
    userRepository: { findActiveById: (id: number) => mockFindActiveById(id) },
  }))

  const loaded = await import("../app.js")
  app = loaded.app
}, 60_000)

afterAll(() => {
  console.error = originalError
  if (originalSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalSecret
})

beforeEach(() => {
  dbCalls = 0
})

const cookieFor = (role: Role) => `${AUTH_COOKIE_NAME}=${jwt.sign({ sub: String(USER_ID), role }, SECRET)}`

const call = (method: Method, path: string, role: Role | null) => {
  if (role) mockFindActiveById.mockResolvedValue({ user_id: USER_ID, role })

  const req = request(app)[method](path)

  return role ? req.set("Cookie", cookieFor(role)) : req
}

type Answer = Awaited<ReturnType<typeof call>>

// An answer of the server to a bad request: JSON with a message, the status that was wanted, and the database never reached
function expectJson(res: Answer, status: number) {
  expect(res.status).toBe(status)
  expect(String(res.headers["content-type"])).toContain("application/json")
  expect(typeof res.body.message).toBe("string")
  expect(dbCalls).toBe(0)
}

// A 400 that says which fields are wrong
function expectFieldErrors(res: Answer) {
  expectJson(res, 400)
  expect(typeof res.body.errors).toBe("object")
  expect(Object.keys(res.body.errors).length).toBeGreaterThan(0)
}

// A 400 that says that there is no usable body
function expectBodyNamed(res: Answer) {
  expectJson(res, 400)
  expect(res.body).toEqual({
    message: VALIDATION_ERROR_MESSAGE,
    errors: { [ERROR_BODY_FIELD]: [ERROR_BODY_NOT_OBJECT] },
  })
}

interface BodyRoute {
  method: Method
  path: string
  role: Role | null
}
const BODY_ROUTES: BodyRoute[] = [
  { method: "post", path: "/api/auth/register", role: null },
  { method: "post", path: "/api/auth/login", role: null },
  { method: "post", path: "/api/contact", role: null },
  { method: "put", path: "/api/users/me/time-zone", role: "USER" },
  { method: "post", path: "/api/properties/search", role: "USER" },
  { method: "post", path: "/api/saved-properties", role: "USER" },
  { method: "post", path: "/api/my-open-houses", role: "USER" },
  { method: "post", path: "/api/notes", role: "USER" },
  { method: "put", path: "/api/notes/1", role: "USER" },
  { method: "put", path: "/api/agent/profile", role: "AGENT" },
  { method: "post", path: "/api/agent/my-properties", role: "AGENT" },
  { method: "post", path: "/api/admin/agents", role: "ADMIN" },
  { method: "put", path: "/api/admin/agents/1", role: "ADMIN" },
  { method: "put", path: "/api/admin/accounts/1", role: "ADMIN" },
]

interface IdRoute {
  method: Method
  path: string
  role: Role | null
  hasBody: boolean
}
const ID_ROUTES: IdRoute[] = [
  { method: "delete", path: "/api/my-open-houses/{id}", role: "USER", hasBody: false },
  { method: "put", path: "/api/notes/{id}", role: "USER", hasBody: true },
  { method: "delete", path: "/api/notes/{id}", role: "USER", hasBody: false },
  { method: "delete", path: "/api/saved-properties/{id}", role: "USER", hasBody: false },
  { method: "patch", path: "/api/notifications/{id}/read", role: "USER", hasBody: false },
  { method: "delete", path: "/api/agent/my-properties/{id}", role: "AGENT", hasBody: false },
  { method: "get", path: "/api/agent/my-properties/{id}/analytics", role: "AGENT", hasBody: false },
  { method: "get", path: "/api/admin/agents/{id}", role: "ADMIN", hasBody: false },
  { method: "put", path: "/api/admin/agents/{id}", role: "ADMIN", hasBody: true },
  { method: "delete", path: "/api/admin/agents/{id}", role: "ADMIN", hasBody: false },
  { method: "put", path: "/api/admin/accounts/{id}", role: "ADMIN", hasBody: true },
  { method: "delete", path: "/api/admin/accounts/{id}", role: "ADMIN", hasBody: false },
  { method: "get", path: "/api/agents/{id}", role: null, hasBody: false },
]

interface QueryRoute {
  path: string
  role: Role | null
  queries: string[]
}
const PAGING = ["page=abc", "page=0", "pageSize=1000", "pageSize=abc"]
const QUERY_ROUTES: QueryRoute[] = [
  { path: "/api/saved-properties", role: "USER", queries: PAGING },
  { path: "/api/notifications", role: "USER", queries: PAGING },
  { path: "/api/agent/my-properties", role: "AGENT", queries: PAGING },
  { path: "/api/agent/my-properties/1/analytics", role: "AGENT", queries: ["period=abc", "period="] },
  { path: "/api/agencies", role: null, queries: ["area=", "area=1", "area=%20%20", "page=abc", "pageSize=1000"] },
  { path: "/api/agents", role: null, queries: ["area=", "area=1", "agencyId=abc", "page=abc", "pageSize=1000"] },
  { path: "/api/admin/accounts", role: "ADMIN", queries: [...PAGING, "role=ADMIN", "status=x", "q=" + "a".repeat(200)] },
  { path: "/api/admin/agencies", role: "ADMIN", queries: PAGING },
]

const BAD_IDS = ["abc", "0", "-1", "07", "1e2", "2147483648"]
const BAD_PROPERTY_IDS = ["a%20b", "..%2Fx", "x".repeat(65)]
const label = (text: string) => text.slice(0, 40)

for (const route of BODY_ROUTES) {
  describe(`${route.method.toUpperCase()} ${route.path}: a body that cannot be used`, () => {
    it("names the body when there is none", async () => {
      expectBodyNamed(await call(route.method, route.path, route.role))
    })

    it("names the body for a JSON array", async () => {
      expectBodyNamed(await call(route.method, route.path, route.role).send([]))
    })

    it("names the body for a body that is not JSON", async () => {
      expectBodyNamed(await call(route.method, route.path, route.role).set("Content-Type", "text/plain").send("hello"))
    })

    it("says that the JSON is not valid for a body that cannot be read", async () => {
      const res = await call(route.method, route.path, route.role).set("Content-Type", "application/json").send("{bad json")

      expectJson(res, 400)
      expect(res.body).toEqual({ message: ERROR_INVALID_JSON })
    })

    it("names the fields that are missing for an empty object", async () => {
      expectFieldErrors(await call(route.method, route.path, route.role).send({}))
    })
  })
}

for (const route of ID_ROUTES) {
  describe(`${route.method.toUpperCase()} ${route.path}: an id that is not valid`, () => {
    it.each(BAD_IDS)("answers 400 and names the id for %j", async (id) => {
      const req = call(route.method, route.path.replace("{id}", id), route.role)

      expectFieldErrors(await (route.hasBody ? req.send({ name: "x", content: "x" }) : req))
    })
  })
}

for (const route of QUERY_ROUTES) {
  describe(`GET ${route.path}: a query that is not valid`, () => {
    it.each(route.queries.map((query) => [label(query), query] as const))(
      "answers 400 and names the field for ?%s",
      async (_name, query) => {
        expectFieldErrors(await call("get", `${route.path}?${query}`, route.role))
      },
    )
  })
}

describe("GET /api/properties/:externalId: an id that is not valid", () => {
  it.each(BAD_PROPERTY_IDS.map((id) => [label(id), id] as const))("answers 400 for %s", async (_name, id) => {
    expectFieldErrors(await call("get", `/api/properties/${id}`, "USER"))
  })
})

describe("a path or a method that does not exist", () => {
  it.each([
    ["get", "/api/nothing-here"],
    ["get", "/nothing-here"],
    ["patch", "/api/auth/login"],
  ] as const)("answers 404 in JSON, not as a page of HTML, for %s %s", async (method, path) => {
    const res = await call(method, path, null)

    expectJson(res, 404)
    expect(res.body).toEqual({ message: ERROR_ROUTE_NOT_FOUND })
  })
})

describe("a body above the limit", () => {
  it("answers 413", async () => {
    const res = await call("post", "/api/auth/login", null)
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ email: "a".repeat(150_000) }))

    expectJson(res, 413)
    expect(res.body).toEqual({ message: ERROR_BODY_TOO_LARGE })
  })
})

describe("the table of the routes that read a body", () => {
  it("has a route for every use of requireJsonBody in the route files", () => {
    const folder = "src/routes"
    const uses = readdirSync(folder)
      .filter((file) => file.endsWith(".routes.ts"))
      .map((file) => readFileSync(`${folder}/${file}`, "utf8").split("requireJsonBody,").length - 1)
      .reduce((total, count) => total + count, 0)

    expect(uses).toBe(BODY_ROUTES.length)
  })
})
