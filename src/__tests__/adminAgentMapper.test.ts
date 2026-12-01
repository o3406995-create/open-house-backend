import { describe, it, expect } from "@jest/globals"
import { toAdminAgent, type AdminAgentRow } from "../mappers/adminAgentMapper.js"

const CREATED = new Date("2026-01-02T03:04:05.000Z")
const UPDATED = new Date("2026-02-03T04:05:06.000Z")

const ROW: AdminAgentRow = {
  agent_id: 5,
  bio: "Twenty years in West End.",
  profile_image: "https://example.com/a.jpg",
  website: "https://agent.example.com",
  license_number: "LIC-12345",
  contact_email: "contact@agent.example.com",
  published: true,
  created_at: CREATED,
  updated_at: UPDATED,
  user: { user_id: 12, name: "Alex Agent", email: "login@example.com", phone: "0400 000 000", status: "ACTIVE" },
  serviceAreas: [{ area: "Toowong" }, { area: "4101" }],
  agency: {
    agency_id: 3,
    name: "Riverside Realty",
    address: "1 River Road",
    suburb: "West End",
    state: "QLD",
    postcode: "4101",
    phone: "07 3000 0000",
    email: "hello@riverside.example.com",
    website: "https://riverside.example.com",
  },
}

describe("toAdminAgent", () => {
  it("answers the whole agent under the names of the answer", () => {
    expect(toAdminAgent(ROW)).toEqual({
      agentId: 5,
      userId: 12,
      name: "Alex Agent",
      email: "login@example.com",
      phone: "0400 000 000",
      status: "ACTIVE",
      licenseNumber: "LIC-12345",
      contactEmail: "contact@agent.example.com",
      bio: "Twenty years in West End.",
      profileImage: "https://example.com/a.jpg",
      website: "https://agent.example.com",
      published: true,
      serviceAreas: ["Toowong", "4101"],
      agency: {
        agencyId: 3,
        name: "Riverside Realty",
        address: "1 River Road",
        suburb: "West End",
        state: "QLD",
        postcode: "4101",
        phone: "07 3000 0000",
        email: "hello@riverside.example.com",
        website: "https://riverside.example.com",
      },
      createdAt: CREATED,
      updatedAt: UPDATED,
    })
  })

  it("keeps the login, the contact e-mail of the profile and the e-mail of the agency apart", () => {
    const item = toAdminAgent(ROW)

    expect(item.email).toBe("login@example.com")
    expect(item.contactEmail).toBe("contact@agent.example.com")
    expect(item.agency.email).toBe("hello@riverside.example.com")
  })

  it("answers exactly these fields", () => {
    expect(Object.keys(toAdminAgent(ROW)).sort()).toEqual([
      "agency",
      "agentId",
      "bio",
      "contactEmail",
      "createdAt",
      "email",
      "licenseNumber",
      "name",
      "phone",
      "profileImage",
      "published",
      "serviceAreas",
      "status",
      "updatedAt",
      "userId",
      "website",
    ])
  })

  it("answers exactly these fields for the agency", () => {
    expect(Object.keys(toAdminAgent(ROW).agency).sort()).toEqual([
      "address",
      "agencyId",
      "email",
      "name",
      "phone",
      "postcode",
      "state",
      "suburb",
      "website",
    ])
  })

  it("keeps what is not there as null, and an empty list of areas as an empty list", () => {
    const item = toAdminAgent({
      ...ROW,
      bio: null,
      profile_image: null,
      website: null,
      contact_email: null,
      user: { ...ROW.user, phone: null },
      serviceAreas: [],
    })

    expect([item.bio, item.profileImage, item.website, item.contactEmail, item.phone]).toEqual([null, null, null, null, null])
    expect(item.serviceAreas).toEqual([])
  })

  it("keeps published and the status as they are", () => {
    expect(toAdminAgent({ ...ROW, published: false }).published).toBe(false)
    expect(toAdminAgent({ ...ROW, user: { ...ROW.user, status: "DISABLED" } }).status).toBe("DISABLED")
  })

  it("answers the areas in the order that they came", () => {
    const item = toAdminAgent({ ...ROW, serviceAreas: [{ area: "West End" }, { area: "Toowong" }] })

    expect(item.serviceAreas).toEqual(["West End", "Toowong"])
  })

  it("does not let the password or the role out, if a query loaded them by mistake", () => {
    const text = JSON.stringify(
      toAdminAgent({
        ...ROW,
        user: { ...ROW.user, password_hash: "secret-hash", role: "AGENT", is_deleted: false },
      } as unknown as AdminAgentRow),
    )

    expect(text).toContain("login@example.com")
    expect(text).not.toContain("secret-hash")
    expect(text).not.toContain("password")
    expect(text).not.toContain('"role"')
    expect(text).not.toContain("is_deleted")
  })
})
