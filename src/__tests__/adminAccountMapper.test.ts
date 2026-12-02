import { describe, it, expect } from "@jest/globals"
import { toAdminAccount, type AccountRow, type AgentInfoRow } from "../mappers/adminAccountMapper.js"

const CREATED = new Date("2026-01-02T03:04:05.000Z")

const USER: AccountRow = {
  user_id: 12,
  name: "Alex Agent",
  email: "alex@example.com",
  phone: "0400 000 000",
  role: "AGENT",
  status: "ACTIVE",
  created_at: CREATED,
}

const AGENT: AgentInfoRow = { user_id: 12, agent_id: 5, agency: { agency_id: 3, name: "Riverside Realty" } }

describe("toAdminAccount", () => {
  it("answers an agent with its profile and its agency, under the names of the answer", () => {
    expect(toAdminAccount(USER, AGENT)).toEqual({
      userId: 12,
      name: "Alex Agent",
      email: "alex@example.com",
      phone: "0400 000 000",
      role: "AGENT",
      status: "ACTIVE",
      createdAt: CREATED,
      agentId: 5,
      agency: { agencyId: 3, name: "Riverside Realty" },
    })
  })

  it("answers null for the profile and the agency of an account that has none: a user, or an agent without a profile", () => {
    const item = toAdminAccount({ ...USER, role: "USER" }, undefined)

    expect(item.agentId).toBeNull()
    expect(item.agency).toBeNull()
  })

  it("answers exactly these fields", () => {
    expect(Object.keys(toAdminAccount(USER, AGENT)).sort()).toEqual([
      "agency",
      "agentId",
      "createdAt",
      "email",
      "name",
      "phone",
      "role",
      "status",
      "userId",
    ])
  })

  it("answers exactly these fields for the agency", () => {
    expect(Object.keys(toAdminAccount(USER, AGENT).agency ?? {}).sort()).toEqual(["agencyId", "name"])
  })

  it("keeps a phone that is not there as null, and the moment as the same date", () => {
    const item = toAdminAccount({ ...USER, phone: null }, undefined)

    expect(item.phone).toBeNull()
    expect(item.createdAt).toBe(CREATED)
  })

  it("keeps a status that is disabled as it is", () => {
    expect(toAdminAccount({ ...USER, status: "DISABLED" }, undefined).status).toBe("DISABLED")
  })

  it("does not let the password or the deleted flag out, if a query loaded them by mistake", () => {
    const text = JSON.stringify(
      toAdminAccount(
        { ...USER, password_hash: "secret-hash", is_deleted: false, time_zone: "Australia/Brisbane" } as unknown as AccountRow,
        AGENT,
      ),
    )

    expect(text).toContain("alex@example.com")
    expect(text).not.toContain("secret-hash")
    expect(text).not.toContain("password")
    expect(text).not.toContain("is_deleted")
    expect(text).not.toContain("Brisbane")
  })
})
