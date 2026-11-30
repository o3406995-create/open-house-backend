import { describe, it, expect } from "@jest/globals"
import { listAgenciesSchema } from "../validators/agency.validator.js"
import { AGENCY_AREA_MAX_LENGTH, AGENCY_ERROR_AREA } from "../constants/agency.js"

describe("listAgenciesSchema: the area", () => {
  it("reads a postcode as the area", () => {
    expect(listAgenciesSchema.parse({ area: "4101" }).area).toEqual({ kind: "postcode", postcode: "4101" })
  })

  it("reads a name as the beginning of a suburb: in small letters, one space between the words", () => {
    expect(listAgenciesSchema.parse({ area: "  WEST   end " }).area).toEqual({
      kind: "suburb",
      prefix: "west end",
    })
  })

  it.each(["", " ", "w", "41", "410", "41011"])("rejects the area %j", (area) => {
    expect(listAgenciesSchema.safeParse({ area }).success).toBe(false)
  })

  it("rejects an area that is too long", () => {
    expect(listAgenciesSchema.safeParse({ area: "a".repeat(AGENCY_AREA_MAX_LENGTH + 1) }).success).toBe(false)
  })

  it("rejects a missing area", () => {
    expect(listAgenciesSchema.safeParse({}).success).toBe(false)
  })

  it("rejects an area that is given twice", () => {
    expect(listAgenciesSchema.safeParse({ area: ["4101", "4000"] }).success).toBe(false)
  })

  it("says what an area can be when it is wrong", () => {
    const result = listAgenciesSchema.safeParse({ area: "w" })

    expect(JSON.stringify(result.error?.issues)).toContain(AGENCY_ERROR_AREA)
  })

  it("says the same when the area is missing", () => {
    const result = listAgenciesSchema.safeParse({})

    expect(JSON.stringify(result.error?.issues)).toContain(AGENCY_ERROR_AREA)
  })
})

describe("listAgenciesSchema: the pages", () => {
  const AREA = { kind: "postcode", postcode: "4101" }

  it("gives page 1 and 20 to a page when nothing is said", () => {
    expect(listAgenciesSchema.parse({ area: "4101" })).toEqual({ area: AREA, page: 1, pageSize: 20 })
  })

  it("reads page and pageSize from the text of the query", () => {
    expect(listAgenciesSchema.parse({ area: "4101", page: "2", pageSize: "50" })).toEqual({
      area: AREA,
      page: 2,
      pageSize: 50,
    })
  })

  it.each([
    ["page 0", { page: "0" }],
    ["a page that is not a number", { page: "abc" }],
    ["pageSize 0", { pageSize: "0" }],
    ["pageSize 51", { pageSize: "51" }],
  ])("rejects %s", (_label, extra) => {
    expect(listAgenciesSchema.safeParse({ area: "4101", ...extra }).success).toBe(false)
  })

  it("leaves the other keys of the query out", () => {
    expect(listAgenciesSchema.parse({ area: "4101", other: "x" })).toEqual({ area: AREA, page: 1, pageSize: 20 })
  })
})
