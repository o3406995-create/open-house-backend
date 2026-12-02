import { describe, it, expect } from "@jest/globals"
import { listAccountsSchema } from "../validators/accountList.validator.js"
import {
  ACCOUNT_ERROR_PAGE,
  ACCOUNT_ERROR_PAGE_SIZE,
  ACCOUNT_ERROR_ROLE,
  ACCOUNT_ERROR_SEARCH,
  ACCOUNT_ERROR_STATUS,
  ACCOUNT_LIST_DEFAULT_PAGE_SIZE,
  ACCOUNT_LIST_MAX_PAGE_SIZE,
  ACCOUNT_SEARCH_MAX_LENGTH,
} from "../constants/account.js"

const ok = (value: unknown) => listAccountsSchema.safeParse(value).success
const parsed = (value: unknown) => listAccountsSchema.parse(value)
const messages = (value: unknown) => JSON.stringify(listAccountsSchema.safeParse(value).error?.issues)

describe("the defaults and the whole query", () => {
  it("asks for the first page of the default size, with no search and no filter, when nothing is given", () => {
    expect(parsed({})).toEqual({ page: 1, pageSize: ACCOUNT_LIST_DEFAULT_PAGE_SIZE })
  })

  it("reads everything that a query can hold, the numbers from the text", () => {
    expect(parsed({ q: "alex", role: "AGENT", status: "DISABLED", page: "2", pageSize: "10" })).toEqual({
      q: "alex",
      role: "AGENT",
      status: "DISABLED",
      page: 2,
      pageSize: 10,
    })
  })

  it("drops what is not listed: no id, no password, no deleted flag", () => {
    expect(parsed({ role: "USER", password: "hunter22", user_id: 1, is_deleted: true })).toEqual({
      role: "USER",
      page: 1,
      pageSize: ACCOUNT_LIST_DEFAULT_PAGE_SIZE,
    })
  })
})

describe("q", () => {
  it("has no space at the ends", () => {
    expect(parsed({ q: "  alex  " }).q).toBe("alex")
  })

  it.each(["", "   "])("rejects %j: a search has at least one character", (q) => {
    expect(ok({ q })).toBe(false)
  })

  it("accepts the longest search, and rejects one that is longer", () => {
    expect(ok({ q: "a".repeat(ACCOUNT_SEARCH_MAX_LENGTH) })).toBe(true)
    expect(ok({ q: "a".repeat(ACCOUNT_SEARCH_MAX_LENGTH + 1) })).toBe(false)
  })

  it("rejects a q that is given twice in the address", () => {
    expect(ok({ q: ["a", "b"] })).toBe(false)
  })
})

describe("role", () => {
  it.each(["USER", "AGENT"])("accepts %s", (role) => {
    expect(parsed({ role }).role).toBe(role)
  })

  it("reads the role in capitals whatever it was typed in, without the space around it", () => {
    expect(parsed({ role: "agent" }).role).toBe("AGENT")
    expect(parsed({ role: " user " }).role).toBe("USER")
  })

  it.each(["ADMIN", "admin", "", "OWNER"])("rejects %j: an admin is never in the list", (role) => {
    expect(ok({ role })).toBe(false)
  })

  it("rejects a role that is given twice", () => {
    expect(ok({ role: ["USER", "AGENT"] })).toBe(false)
  })
})

describe("status", () => {
  it.each(["ACTIVE", "DISABLED"])("accepts %s", (status) => {
    expect(parsed({ status }).status).toBe(status)
  })

  it("reads the status in capitals whatever it was typed in", () => {
    expect(parsed({ status: "disabled" }).status).toBe("DISABLED")
  })

  it.each(["DELETED", "", "x"])("rejects %j: only active and disabled accounts are in the list", (status) => {
    expect(ok({ status })).toBe(false)
  })
})

describe("page", () => {
  it.each([
    ["1", 1],
    ["7", 7],
  ] as const)("reads %j as %i", (page, expected) => {
    expect(parsed({ page }).page).toBe(expected)
  })

  it.each(["0", "-1", "1.5", "abc", "", " "])("rejects the page %j", (page) => {
    expect(ok({ page })).toBe(false)
  })
})

describe("pageSize", () => {
  it.each([
    ["1", 1],
    [String(ACCOUNT_LIST_MAX_PAGE_SIZE), ACCOUNT_LIST_MAX_PAGE_SIZE],
  ] as const)("reads %j as %i", (pageSize, expected) => {
    expect(parsed({ pageSize }).pageSize).toBe(expected)
  })

  it.each(["0", String(ACCOUNT_LIST_MAX_PAGE_SIZE + 1), "1.5", "abc", "-5"])("rejects the page size %j", (pageSize) => {
    expect(ok({ pageSize })).toBe(false)
  })
})

describe("what each refusal says", () => {
  it("says what a search must be", () => {
    expect(messages({ q: "" })).toContain(ACCOUNT_ERROR_SEARCH)
  })

  it("says what a role must be", () => {
    expect(messages({ role: "ADMIN" })).toContain(ACCOUNT_ERROR_ROLE)
  })

  it("says what a status must be", () => {
    expect(messages({ status: "DELETED" })).toContain(ACCOUNT_ERROR_STATUS)
  })

  it("says what the page and the page size must be", () => {
    expect(messages({ page: "0" })).toContain(ACCOUNT_ERROR_PAGE)
    expect(messages({ pageSize: String(ACCOUNT_LIST_MAX_PAGE_SIZE + 1) })).toContain(ACCOUNT_ERROR_PAGE_SIZE)
  })
})
