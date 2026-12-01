import { describe, it, expect } from "@jest/globals"
import { toAgentProfile, type AgentProfileRow } from "../mappers/agentProfileMapper.js"

const ROW: AgentProfileRow = {
  agent_id: 7,
  bio: "Twenty years in West End.",
  profile_image: "https://example.com/a.jpg",
  website: "https://agent.example.com",
  license_number: "LIC-12345",
  contact_email: "contact@agent.example.com",
  serviceAreas: [{ area: "4101" }, { area: "West End" }],
  user: { name: "Alex Agent", phone: "0400 000 000" },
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

describe("toAgentProfile", () => {
  it("answers the id, the name, the profile, the license number and the phone, and the agency, under the names of the answer", () => {
    expect(toAgentProfile(ROW)).toEqual({
      agentId: 7,
      name: "Alex Agent",
      bio: "Twenty years in West End.",
      profileImage: "https://example.com/a.jpg",
      website: "https://agent.example.com",
      licenseNumber: "LIC-12345",
      phone: "0400 000 000",
      contactEmail: "contact@agent.example.com",
      serviceAreas: ["4101", "West End"],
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

  it("keeps what an agent or an agency has not got as null", () => {
    const item = toAgentProfile({
      ...ROW,
      bio: null,
      profile_image: null,
      website: null,
      contact_email: null,
      serviceAreas: [],
      user: { name: "Alex Agent", phone: null },
      agency: { ...ROW.agency, address: null, suburb: null, state: null, postcode: null, phone: null, email: null, website: null },
    })

    expect([item.bio, item.profileImage, item.website, item.phone, item.contactEmail]).toEqual([null, null, null, null, null])
    expect(item.serviceAreas).toEqual([])
    expect([
      item.agency.address,
      item.agency.suburb,
      item.agency.state,
      item.agency.postcode,
      item.agency.phone,
      item.agency.email,
      item.agency.website,
    ]).toEqual([null, null, null, null, null, null, null])
  })

  it("answers exactly these fields for an agent", () => {
    expect(Object.keys(toAgentProfile(ROW)).sort()).toEqual([
      "agency",
      "agentId",
      "bio",
      "contactEmail",
      "licenseNumber",
      "name",
      "phone",
      "profileImage",
      "serviceAreas",
      "website",
    ])
  })

  it("answers exactly these fields for the agency of an agent", () => {
    expect(Object.keys(toAgentProfile(ROW).agency).sort()).toEqual([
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

  it("keeps the phone of the account and the phone, e-mail and website of the agency apart", () => {
    const item = toAgentProfile(ROW)

    expect(item.phone).toBe("0400 000 000")
    expect(item.website).toBe("https://agent.example.com")
    expect(item.agency.phone).toBe("07 3000 0000")
    expect(item.agency.email).toBe("hello@riverside.example.com")
    expect(item.agency.website).toBe("https://riverside.example.com")
  })

  it("does not let the login, the password, the status or the role out, if a query loaded them by mistake", () => {
    const text = JSON.stringify(
      toAgentProfile({
        ...ROW,
        user_id: 99,
        user: {
          name: "Alex Agent",
          phone: "0400 000 000",
          email: "login@example.com",
          password_hash: "secret-hash",
          status: "ACTIVE",
          role: "AGENT",
        },
      } as unknown as AgentProfileRow),
    )

    expect(text).not.toContain("login@example.com")
    expect(text).not.toContain("secret-hash")
    expect(text).not.toContain('"role"')
    expect(text).not.toContain('"status"')
    expect(text).not.toContain("user_id")
  })

  it("answers the contact e-mail of the profile, and never the login of the account", () => {
    const item = toAgentProfile({
      ...ROW,
      user: { name: "Alex Agent", phone: "0400 000 000", email: "login@example.com" },
    } as unknown as AgentProfileRow)

    expect(item.contactEmail).toBe("contact@agent.example.com")
    expect(JSON.stringify(item)).not.toContain("login@example.com")
  })

  it("answers the service areas as a list of texts, in the order that they came", () => {
    const item = toAgentProfile({ ...ROW, serviceAreas: [{ area: "Toowong" }, { area: "4101" }, { area: "West End" }] })

    expect(item.serviceAreas).toEqual(["Toowong", "4101", "West End"])
  })
})
