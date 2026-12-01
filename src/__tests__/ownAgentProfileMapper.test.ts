import { describe, it, expect } from "@jest/globals"
import { toOwnAgentProfile, type OwnAgentProfileRow } from "../mappers/ownAgentProfileMapper.js"

const ROW: OwnAgentProfileRow = {
  agent_id: 7,
  bio: "Twenty years in West End.",
  profile_image: "https://example.com/a.jpg",
  website: "https://agent.example.com",
  license_number: "LIC-12345",
  contact_email: "contact@agent.example.com",
  published: true,
  user: { name: "Alex Agent", email: "login@example.com", phone: "0400 000 000" },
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

describe("toOwnAgentProfile", () => {
  it("answers the whole profile under the names of the answer", () => {
    expect(toOwnAgentProfile(ROW)).toEqual({
      agentId: 7,
      name: "Alex Agent",
      email: "login@example.com",
      phone: "0400 000 000",
      contactEmail: "contact@agent.example.com",
      bio: "Twenty years in West End.",
      profileImage: "https://example.com/a.jpg",
      website: "https://agent.example.com",
      licenseNumber: "LIC-12345",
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
    })
  })

  it("keeps the login of the account, the contact e-mail of the profile and the e-mail of the agency apart", () => {
    const item = toOwnAgentProfile(ROW)

    expect(item.email).toBe("login@example.com")
    expect(item.contactEmail).toBe("contact@agent.example.com")
    expect(item.agency.email).toBe("hello@riverside.example.com")
  })

  it("answers exactly these fields for an agent", () => {
    expect(Object.keys(toOwnAgentProfile(ROW)).sort()).toEqual([
      "agency",
      "agentId",
      "bio",
      "contactEmail",
      "email",
      "licenseNumber",
      "name",
      "phone",
      "profileImage",
      "published",
      "serviceAreas",
      "website",
    ])
  })

  it("answers exactly these fields for the agency", () => {
    expect(Object.keys(toOwnAgentProfile(ROW).agency).sort()).toEqual([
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
    const item = toOwnAgentProfile({
      ...ROW,
      bio: null,
      profile_image: null,
      website: null,
      contact_email: null,
      user: { name: "Alex Agent", email: "login@example.com", phone: null },
      serviceAreas: [],
    })

    expect([item.bio, item.profileImage, item.website, item.contactEmail, item.phone]).toEqual([null, null, null, null, null])
    expect(item.serviceAreas).toEqual([])
  })

  it("keeps published as it is: true stays true and false stays false", () => {
    expect(toOwnAgentProfile({ ...ROW, published: true }).published).toBe(true)
    expect(toOwnAgentProfile({ ...ROW, published: false }).published).toBe(false)
  })

  it("answers the areas as a list of texts, in the order that they came", () => {
    const item = toOwnAgentProfile({ ...ROW, serviceAreas: [{ area: "West End" }, { area: "Toowong" }, { area: "4101" }] })

    expect(item.serviceAreas).toEqual(["West End", "Toowong", "4101"])
  })

  it("does not let the password, the status or the role out, if a query loaded them by mistake", () => {
    const text = JSON.stringify(
      toOwnAgentProfile({
        ...ROW,
        user_id: 99,
        user: {
          name: "Alex Agent",
          email: "login@example.com",
          phone: "0400 000 000",
          password_hash: "secret-hash",
          status: "ACTIVE",
          role: "AGENT",
        },
      } as unknown as OwnAgentProfileRow),
    )

    expect(text).toContain("login@example.com")
    expect(text).not.toContain("secret-hash")
    expect(text).not.toContain('"role"')
    expect(text).not.toContain('"status"')
    expect(text).not.toContain("user_id")
  })
})
