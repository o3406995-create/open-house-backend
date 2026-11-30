import { describe, it, expect } from "@jest/globals"
import { matchesArea, parseArea, sortAgenciesByName, type Area } from "../helper/agencyArea.js"
import { AGENCY_AREA_MAX_LENGTH } from "../constants/agency.js"

describe("parseArea", () => {
  it("reads four digits as a postcode", () => {
    expect(parseArea("4101")).toEqual({ kind: "postcode", postcode: "4101" })
  })

  it("ignores the space around a postcode", () => {
    expect(parseArea("  4101 ")).toEqual({ kind: "postcode", postcode: "4101" })
  })

  it("reads a name as a suburb, in small letters, with one space between the words", () => {
    expect(parseArea("  WEST   end ")).toEqual({ kind: "suburb", prefix: "west end" })
  })

  it("accepts a name of two letters", () => {
    expect(parseArea("st")).toEqual({ kind: "suburb", prefix: "st" })
  })

  it.each(["", " ", "w", "  x "])("is null for %j: it is too short", (value) => {
    expect(parseArea(value)).toBeNull()
  })

  it.each(["41", "410", "41011", "0"])("is null for the digits %j: it is not a postcode", (value) => {
    expect(parseArea(value)).toBeNull()
  })

  it("is null for a text that is too long", () => {
    expect(parseArea("a".repeat(AGENCY_AREA_MAX_LENGTH + 1))).toBeNull()
  })

  it("accepts a text of the longest length", () => {
    expect(parseArea("a".repeat(AGENCY_AREA_MAX_LENGTH))).toEqual({
      kind: "suburb",
      prefix: "a".repeat(AGENCY_AREA_MAX_LENGTH),
    })
  })
})

const postcode = (value: string): Area => ({ kind: "postcode", postcode: value })
const suburb = (value: string): Area => ({ kind: "suburb", prefix: value })

describe("matchesArea: a postcode", () => {
  it("matches the same postcode", () => {
    expect(matchesArea(postcode("4101"), { postcode: "4101", suburb: "West End" })).toBe(true)
  })

  it("does not match another postcode", () => {
    expect(matchesArea(postcode("4101"), { postcode: "4000", suburb: "West End" })).toBe(false)
  })

  it("does not match an agency that has no postcode", () => {
    expect(matchesArea(postcode("4101"), { postcode: null, suburb: "West End" })).toBe(false)
  })

  it("ignores the space around the postcode of the agency", () => {
    expect(matchesArea(postcode("4101"), { postcode: " 4101 ", suburb: null })).toBe(true)
  })

  it("does not look at the suburb", () => {
    expect(matchesArea(postcode("4101"), { postcode: "4000", suburb: "4101" })).toBe(false)
  })
})

describe("matchesArea: a suburb", () => {
  it("matches the whole name, whatever the capitals", () => {
    expect(matchesArea(suburb("west end"), { postcode: "4101", suburb: "WEST End" })).toBe(true)
  })

  it("matches the beginning of the name", () => {
    expect(matchesArea(suburb("west"), { postcode: "4101", suburb: "West End" })).toBe(true)
  })

  it("does not match the middle or the end of the name", () => {
    expect(matchesArea(suburb("end"), { postcode: "4101", suburb: "West End" })).toBe(false)
  })

  it("does not match when the text is longer than the name", () => {
    expect(matchesArea(suburb("west end qld"), { postcode: "4101", suburb: "West End" })).toBe(false)
  })

  it("ignores extra space in the name of the agency", () => {
    expect(matchesArea(suburb("west end"), { postcode: "4101", suburb: " West   End " })).toBe(true)
  })

  it("does not match an agency that has no suburb", () => {
    expect(matchesArea(suburb("west"), { postcode: "4101", suburb: null })).toBe(false)
  })

  it("does not look at the postcode", () => {
    expect(matchesArea(suburb("40"), { postcode: "4000", suburb: "Toowong" })).toBe(false)
  })
})

describe("sortAgenciesByName", () => {
  it("sorts by name, whatever the capitals and the space", () => {
    const sorted = sortAgenciesByName([
      { agency_id: 1, name: "Beta" },
      { agency_id: 2, name: "alpha" },
      { agency_id: 3, name: "  Gamma" },
    ])

    expect(sorted.map((agency) => agency.agency_id)).toEqual([2, 1, 3])
  })

  it("puts the one that was made first before the other when the names are the same", () => {
    const sorted = sortAgenciesByName([
      { agency_id: 5, name: "Same" },
      { agency_id: 3, name: "same" },
    ])

    expect(sorted.map((agency) => agency.agency_id)).toEqual([3, 5])
  })

  it("does not change the list that it was given", () => {
    const list = [
      { agency_id: 1, name: "Beta" },
      { agency_id: 2, name: "Alpha" },
    ]

    sortAgenciesByName(list)

    expect(list.map((agency) => agency.agency_id)).toEqual([1, 2])
  })

  it("answers an empty list for an empty list", () => {
    expect(sortAgenciesByName([])).toEqual([])
  })
})
