import { describe, it, expect } from "@jest/globals"
import { toServiceAreaText, uniqueAreas } from "../helper/serviceAreas.js"
import { AGENCY_AREA_MAX_LENGTH } from "../constants/agency.js"

describe("toServiceAreaText", () => {
  it("keeps the capitals as they were typed, with one space between the words", () => {
    expect(toServiceAreaText("  West   End ")).toBe("West End")
  })

  it("keeps a postcode", () => {
    expect(toServiceAreaText(" 4101 ")).toBe("4101")
  })

  it.each(["", "w", "410", "41011"])("is null for %j: it is neither a suburb nor a postcode", (value) => {
    expect(toServiceAreaText(value)).toBeNull()
  })

  it("is null for a text that is too long", () => {
    expect(toServiceAreaText("a".repeat(AGENCY_AREA_MAX_LENGTH + 1))).toBeNull()
  })
})

describe("uniqueAreas", () => {
  it("removes an area that is there twice, whatever the capitals, and keeps the first spelling", () => {
    expect(uniqueAreas(["Toowong", "toowong", "TOOWONG", "4101"])).toEqual(["Toowong", "4101"])
  })

  it("ignores the spacing when it compares", () => {
    expect(uniqueAreas(["West End", " west  end "])).toEqual(["West End"])
  })

  it("keeps the order that the list came in", () => {
    expect(uniqueAreas(["West End", "4101", "Toowong"])).toEqual(["West End", "4101", "Toowong"])
  })

  it("answers an empty list for an empty list", () => {
    expect(uniqueAreas([])).toEqual([])
  })

  it("does not change the list that it was given", () => {
    const list = ["Toowong", "toowong"]

    uniqueAreas(list)

    expect(list).toEqual(["Toowong", "toowong"])
  })
})
