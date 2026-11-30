import { describe, it, expect } from "@jest/globals"
import { toAgentListItem, type AgentDirectoryRow } from "../mappers/agentDirectoryMapper.js"

const ROW: AgentDirectoryRow = {
  agent_id: 7,
  bio: "Twenty years in West End.",
  profile_image: "https://example.com/a.jpg",
  website: "https://agent.example.com",
  user: { name: "Alex Agent" },
  agency: { agency_id: 3, name: "Riverside Realty", suburb: "West End", state: "QLD", postcode: "4101" },
}

describe("toAgentListItem", () => {
  it("answers the id, the name, the profile and the agency under the names of the answer", () => {
    expect(toAgentListItem(ROW)).toEqual({
      agentId: 7,
      name: "Alex Agent",
      bio: "Twenty years in West End.",
      profileImage: "https://example.com/a.jpg",
      website: "https://agent.example.com",
      agency: { agencyId: 3, name: "Riverside Realty", suburb: "West End", state: "QLD", postcode: "4101" },
    })
  })

  it("keeps what an agent or an agency has not got as null", () => {
    const item = toAgentListItem({
      ...ROW,
      bio: null,
      profile_image: null,
      website: null,
      agency: { ...ROW.agency, suburb: null, state: null, postcode: null },
    })

    expect([item.bio, item.profileImage, item.website]).toEqual([null, null, null])
    expect([item.agency.suburb, item.agency.state, item.agency.postcode]).toEqual([null, null, null])
  })

  it("answers exactly these fields for an agent: no way to reach the account", () => {
    expect(Object.keys(toAgentListItem(ROW)).sort()).toEqual([
      "agency",
      "agentId",
      "bio",
      "name",
      "profileImage",
      "website",
    ])
  })

  it("answers exactly these fields for the agency of an agent", () => {
    expect(Object.keys(toAgentListItem(ROW).agency).sort()).toEqual([
      "agencyId",
      "name",
      "postcode",
      "state",
      "suburb",
    ])
  })

  it("does not let a column out that a query loaded by mistake", () => {
    const text = JSON.stringify(
      toAgentListItem({
        ...ROW,
        license_number: "LIC-SECRET",
        user_id: 99,
        user: {
          name: "Alex Agent",
          email: "private@example.com",
          phone: "0400 000 000",
          password_hash: "secret-hash",
        },
      } as unknown as AgentDirectoryRow),
    )

    expect(text).not.toContain("private@example.com")
    expect(text).not.toContain("0400 000 000")
    expect(text).not.toContain("secret-hash")
    expect(text).not.toContain("LIC-SECRET")
  })
})
