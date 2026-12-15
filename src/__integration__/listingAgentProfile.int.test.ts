import { describe, it, expect, beforeEach, afterAll } from "@jest/globals"
import request from "supertest"
import { app } from "../app.js"
import { prisma } from "../lib/prisma.js"
import { AUTH_COOKIE_NAME } from "../constants/auth.js"
import { devSeedRepository } from "../repositories/devSeed.repository.js"
import { closeDatabase, resetDatabase } from "./support/database.js"

// The link between the listing agent of a property and the agent of this platform, through the real application and a real
// database. The demo data has Sarah (sarah.agent@example.com), whose public contact e-mail is the e-mail of the listing agent of
// mock-1, and James, whose contact e-mail is not set.
const DEMO_PASSWORD = "DemoPassword123!"

beforeEach(async () => {
  await resetDatabase()
  await devSeedRepository.seed()
})

afterAll(async () => {
  await closeDatabase()
})

async function cookieOfAlex(): Promise<string> {
  const res = await request(app).post("/api/auth/login").send({ email: "alex.user@example.com", password: DEMO_PASSWORD })
  expect(res.status).toBe(200)
  const header = (res.headers["set-cookie"] ?? []) as string[]
  return header.find((item) => item.startsWith(`${AUTH_COOKIE_NAME}=`))!.split(";")[0]!
}

const agentOf = async (externalId: string) => {
  const res = await request(app).get(`/api/properties/${externalId}`).set("Cookie", await cookieOfAlex())
  expect(res.status).toBe(200)
  return res.body.property.agent as { email: string | null; agentId: number | null } | null
}

const sarah = () =>
  prisma.agentProfile.findFirstOrThrow({ where: { user: { email: "sarah.agent@example.com" } }, select: { agent_id: true, user_id: true } })

describe("the agent profile of the listing agent of a property", () => {
  it("gives the id of Sarah's profile for mock-1, and the profile is there at that id", async () => {
    const { agent_id } = await sarah()

    const agent = await agentOf("mock-1")

    expect(agent?.agentId).toBe(agent_id)
    const profile = await request(app).get(`/api/agents/${agent_id}`)
    expect(profile.status).toBe(200)
    expect(profile.body.agent.name).toBe("Sarah Mitchell")
  })

  it("gives a null agentId when the listing agent has no e-mail, and when no profile has it", async () => {
    expect((await agentOf("mock-2"))?.agentId).toBeNull()
    await prisma.agentProfile.updateMany({ data: { contact_email: "someone.else@example.com" } })
    expect((await agentOf("mock-1"))?.agentId).toBeNull()
  })

  it("gives a null agentId when the profile is not published", async () => {
    const { agent_id } = await sarah()
    await prisma.agentProfile.update({ where: { agent_id }, data: { published: false } })

    expect((await agentOf("mock-1"))?.agentId).toBeNull()
  })

  it("gives a null agentId when the account of the agent is disabled", async () => {
    const { user_id } = await sarah()
    await prisma.user.update({ where: { user_id }, data: { status: "DISABLED" } })

    expect((await agentOf("mock-1"))?.agentId).toBeNull()
  })

  it("does not match the e-mail of the account, which is the login", async () => {
    const { agent_id } = await sarah()
    await prisma.agentProfile.update({ where: { agent_id }, data: { contact_email: null } })
    await prisma.user.update({ where: { email: "sarah.agent@example.com" }, data: { email: "sarah@example.com" } })

    expect((await agentOf("mock-1"))?.agentId).toBeNull()
  })
})
