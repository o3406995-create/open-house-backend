import { describe, it, expect, beforeEach, afterAll } from "@jest/globals"
import request from "supertest"
import { app } from "../app.js"
import { prisma } from "../lib/prisma.js"
import { AUTH_COOKIE_NAME } from "../constants/auth.js"
import { closeDatabase, currentDatabaseName, resetDatabase } from "./support/database.js"

// The foundation of the integration tests: the real application, a real database, an empty start for each test. If one of these fails,
// the journeys that are built on them cannot be trusted.
const PASSWORD = "Password123!"

function registration(email = "smoke@example.com") {
  return { name: "Smoke Tester", email, password: PASSWORD }
}

function cookieOf(res: request.Response): string {
  const header = (res.headers["set-cookie"] ?? []) as string[]
  const cookie = header.find((item) => item.startsWith(`${AUTH_COOKIE_NAME}=`))
  expect(cookie).toBeDefined()
  return cookie!.split(";")[0]!
}

beforeEach(async () => {
  await resetDatabase()
})

afterAll(async () => {
  await closeDatabase()
})

describe("the integration test foundation", () => {
  it("works in a test database, the one that the environment names", async () => {
    const name = await currentDatabaseName()

    expect(name).toMatch(/_test$/)
    expect(process.env.DATABASE_URL).toContain(`/${name}`)
  })

  it("uses the mock provider and a secret that is not a real one", () => {
    expect(process.env.PROPERTY_DATA_SOURCE).toBe("mock")
    expect(process.env.JWT_SECRET).toBe("integration-test-secret")
  })

  it("starts each test with empty tables", async () => {
    expect(await prisma.user.count()).toBe(0)
    expect(await prisma.agency.count()).toBe(0)
    expect(await prisma.property.count()).toBe(0)
  })

  it("registers an account for real: the row is in the database, the password is only stored as a hash, and the cookie logs in", async () => {
    const res = await request(app).post("/api/auth/register").send(registration())

    expect(res.status).toBe(201)
    const row = await prisma.user.findUnique({ where: { email: "smoke@example.com" } })
    expect(row).toMatchObject({ name: "Smoke Tester", role: "USER", status: "ACTIVE", is_deleted: false })
    expect(row!.password_hash).not.toBe(PASSWORD)
    expect(row!.password_hash.length).toBeGreaterThan(20)

    const me = await request(app).get("/api/users/me").set("Cookie", cookieOf(res))
    expect(me.status).toBe(200)
    expect(me.body.user.email).toBe("smoke@example.com")
  })

  it("answers 409 for the same e-mail twice: the unique key of the database is at work", async () => {
    await request(app).post("/api/auth/register").send(registration())

    const again = await request(app).post("/api/auth/register").send(registration())

    expect(again.status).toBe(409)
    expect(await prisma.user.count()).toBe(1)
  })

  it("empties the tables and starts the numbering again", async () => {
    await request(app).post("/api/auth/register").send(registration("first@example.com"))
    const first = await prisma.user.findUniqueOrThrow({ where: { email: "first@example.com" } })

    await resetDatabase()

    expect(await prisma.user.count()).toBe(0)
    await request(app).post("/api/auth/register").send(registration("second@example.com"))
    const second = await prisma.user.findUniqueOrThrow({ where: { email: "second@example.com" } })
    expect(second.user_id).toBe(first.user_id)
  })
})
