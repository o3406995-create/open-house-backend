import { describe, it, expect } from "@jest/globals"
import { matchesAccountSearch, normalizeSearch, pageOf } from "../helper/accountSearch.js"

const ALEX = { name: "Alex Agent", email: "alex@example.com" }

describe("normalizeSearch", () => {
  it("takes the space away from the ends", () => {
    expect(normalizeSearch("  alex ")).toBe("alex")
  })

  it("makes a run of white space one space", () => {
    expect(normalizeSearch("alex \t  agent")).toBe("alex agent")
  })

  it("writes everything in small letters", () => {
    expect(normalizeSearch("ALEX Agent")).toBe("alex agent")
  })

  it.each(["", "   "])("is empty for %j", (text) => {
    expect(normalizeSearch(text)).toBe("")
  })
})

describe("matchesAccountSearch", () => {
  it.each(["alex", "agent", "ex ag", "t"])("finds a part of the name: %j", (search) => {
    expect(matchesAccountSearch(ALEX, search)).toBe(true)
  })

  it("does not mind the capitals of the search or of the name", () => {
    expect(matchesAccountSearch({ name: "ALEX agent", email: "x@y.com" }, "Alex AGENT")).toBe(true)
  })

  it("finds a part of the e-mail, also the part after the @", () => {
    expect(matchesAccountSearch(ALEX, "@example.com")).toBe(true)
    expect(matchesAccountSearch(ALEX, "alex@")).toBe(true)
  })

  it("does not mind the spacing of the search or of the name", () => {
    expect(matchesAccountSearch({ name: "Alex   Agent", email: "x@y.com" }, "  alex agent ")).toBe(true)
  })

  it("does not find what is in neither", () => {
    expect(matchesAccountSearch(ALEX, "blair")).toBe(false)
  })

  it("never joins the name and the e-mail: a search that spans both finds nothing", () => {
    expect(matchesAccountSearch(ALEX, "agent alex@")).toBe(false)
  })

  it.each(["", "   "])("matches every account when the search is %j", (search) => {
    expect(matchesAccountSearch(ALEX, search)).toBe(true)
  })
})

describe("pageOf", () => {
  const items = [1, 2, 3, 4, 5]

  it("answers the first page", () => {
    expect(pageOf(items, 1, 2)).toEqual([1, 2])
  })

  it("answers the last page, which may be short", () => {
    expect(pageOf(items, 3, 2)).toEqual([5])
  })

  it("answers an empty list for a page after the end", () => {
    expect(pageOf(items, 4, 2)).toEqual([])
  })

  it("answers everything when the page is larger than the list", () => {
    expect(pageOf(items, 1, 50)).toEqual(items)
  })

  it("does not change the list that it was given", () => {
    const list = [1, 2, 3]

    pageOf(list, 1, 2)

    expect(list).toEqual([1, 2, 3])
  })
})
