import { describe, it, expect } from "@jest/globals"
import { listAgentsSchema } from "../validators/agentDirectory.validator.js"
import { AGENT_ERROR_AGENCY_ID } from "../constants/agentDirectory.js"

const AREA = { kind: "postcode", postcode: "4101" }

describe("listAgentsSchema: the area", () => {
  it("reads the area like the list of agencies does", () => {
    expect(listAgentsSchema.parse({ area: "4101" }).area).toEqual(AREA)
    expect(listAgentsSchema.parse({ area: "  WEST   end " }).area).toEqual({ kind: "suburb", prefix: "west end" })
  })

  it.each(["", "w", "410"])("rejects the area %j", (area) => {
    expect(listAgentsSchema.safeParse({ area }).success).toBe(false)
  })

  it("rejects a missing area, also when an agency is given", () => {
    expect(listAgentsSchema.safeParse({ agencyId: "7" }).success).toBe(false)
  })
})

describe("listAgentsSchema: the agency", () => {
  it("has no agency when none is given", () => {
    expect(listAgentsSchema.parse({ area: "4101" }).agencyId).toBeUndefined()
  })

  it("reads the id of an agency as a number", () => {
    expect(listAgentsSchema.parse({ area: "4101", agencyId: "7" }).agencyId).toBe(7)
  })

  it.each(["0", "-1", "abc", "1e2", "07", " 7", "2147483648", ""])("rejects the agency id %j", (agencyId) => {
    expect(listAgentsSchema.safeParse({ area: "4101", agencyId }).success).toBe(false)
  })

  it("rejects an agency id that is given twice", () => {
    expect(listAgentsSchema.safeParse({ area: "4101", agencyId: ["7", "8"] }).success).toBe(false)
  })

  it("says what an agency id must be when it is wrong", () => {
    const result = listAgentsSchema.safeParse({ area: "4101", agencyId: "abc" })

    expect(JSON.stringify(result.error?.issues)).toContain(AGENT_ERROR_AGENCY_ID)
  })
})

describe("listAgentsSchema: the pages", () => {
  it("gives page 1 and 20 to a page when nothing is said", () => {
    expect(listAgentsSchema.parse({ area: "4101" })).toEqual({ area: AREA, page: 1, pageSize: 20 })
  })

  it("rejects a page size above 50", () => {
    expect(listAgentsSchema.safeParse({ area: "4101", pageSize: "51" }).success).toBe(false)
  })

  it("leaves the other keys of the query out", () => {
    expect(listAgentsSchema.parse({ area: "4101", other: "x" })).toEqual({ area: AREA, page: 1, pageSize: 20 })
  })
})
