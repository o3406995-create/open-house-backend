import { describe, it, expect } from "@jest/globals"
import { toAgencyListItem, type AgencyDirectoryRow } from "../mappers/agencyDirectoryMapper.js"

const ROW: AgencyDirectoryRow = {
  agency_id: 7,
  name: "Riverside Realty",
  address: "1 River Road",
  suburb: "West End",
  state: "QLD",
  postcode: "4101",
  phone: "07 3000 0000",
  email: "hello@riverside.example.com",
  website: "https://riverside.example.com",
  _count: { agents: 3 },
}

describe("toAgencyListItem", () => {
  it("answers the id, the name and the details of the agency under the names of the answer", () => {
    expect(toAgencyListItem(ROW)).toEqual({
      agencyId: 7,
      name: "Riverside Realty",
      address: "1 River Road",
      suburb: "West End",
      state: "QLD",
      postcode: "4101",
      phone: "07 3000 0000",
      email: "hello@riverside.example.com",
      website: "https://riverside.example.com",
      agentCount: 3,
    })
  })

  it("answers the number of agents that were counted", () => {
    expect(toAgencyListItem({ ...ROW, _count: { agents: 0 } }).agentCount).toBe(0)
  })

  it("keeps what an agency has not got as null", () => {
    const item = toAgencyListItem({
      ...ROW,
      address: null,
      suburb: null,
      state: null,
      postcode: null,
      phone: null,
      email: null,
      website: null,
    })

    expect([item.address, item.suburb, item.state, item.postcode, item.phone, item.email, item.website]).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ])
  })

  it("answers exactly these fields: nothing about an agent", () => {
    expect(Object.keys(toAgencyListItem(ROW)).sort()).toEqual([
      "address",
      "agencyId",
      "agentCount",
      "email",
      "name",
      "phone",
      "postcode",
      "state",
      "suburb",
      "website",
    ])
  })

  it("does not let a column out that a query loaded by mistake", () => {
    const text = JSON.stringify(
      toAgencyListItem({
        ...ROW,
        agents: [{ user: { name: "Private Person", email: "private@example.com", password_hash: "secret" } }],
      } as unknown as AgencyDirectoryRow),
    )

    expect(text).not.toContain("Private Person")
    expect(text).not.toContain("private@example.com")
    expect(text).not.toContain("secret")
  })
})
