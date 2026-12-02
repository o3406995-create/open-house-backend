import { describe, it, expect } from "@jest/globals"
import { updateAccountSchema } from "../validators/accountUpdate.validator.js"
import { AGENCY_EMAIL_MAX_LENGTH, AGENT_NAME_MAX_LENGTH } from "../constants/admin.js"
import { ACCOUNT_ERROR_STATUS, ADMIN_UPDATE_ERROR_EMPTY } from "../constants/account.js"

const ok = (value: unknown) => updateAccountSchema.safeParse(value).success
const parsed = (value: unknown) => updateAccountSchema.parse(value)
const messages = (value: unknown) => JSON.stringify(updateAccountSchema.safeParse(value).error?.issues)
const fieldErrors = (value: unknown) => updateAccountSchema.safeParse(value).error?.flatten().fieldErrors

// One valid value for each field that can be given alone
const ONE_FIELD: [string, unknown][] = [
  ["name", "Alex"],
  ["email", "alex@example.com"],
  ["phone", "0400 000 000"],
  ["status", "DISABLED"],
]

describe("the body", () => {
  it.each(ONE_FIELD)("accepts %s alone and keeps nothing else", (field, value) => {
    expect(parsed({ [field]: value })).toEqual({ [field]: value })
  })

  it("accepts the four fields at once and answers them as they will be written", () => {
    const all = { name: "Alex", email: "alex@example.com", phone: "0400 000 000", status: "DISABLED" }

    expect(parsed(all)).toEqual(all)
  })

  it("rejects an empty body, and says so under body", () => {
    expect(ok({})).toBe(false)
    expect(fieldErrors({})).toEqual({ body: [ADMIN_UPDATE_ERROR_EMPTY] })
  })

  it("rejects a body that has only keys that are not listed: no role and no password can be set here", () => {
    expect(ok({ role: "ADMIN", password: "hunter22" })).toBe(false)
    expect(fieldErrors({ role: "ADMIN", password: "hunter22" })).toEqual({ body: [ADMIN_UPDATE_ERROR_EMPTY] })
  })

  it("drops the keys that are not listed: no role, no password, no ids, no deleted flag", () => {
    expect(parsed({ name: "Alex", role: "ADMIN", password: "hunter22", user_id: 1, is_deleted: true })).toEqual({
      name: "Alex",
    })
  })

  it.each(["name", "email", "status"])("does not let %s be null", (field) => {
    expect(ok({ [field]: null })).toBe(false)
  })

  it("lets the phone be emptied with null", () => {
    expect(parsed({ phone: null })).toEqual({ phone: null })
  })

  it("reads a phone that is only space as null", () => {
    expect(parsed({ phone: "   " })).toEqual({ phone: null })
  })

  it("names every field that is wrong, and no other", () => {
    const keys = Object.keys(fieldErrors({ name: "", status: "DELETED", phone: "0400 000 000" }) ?? {})

    expect(keys.sort()).toEqual(["name", "status"])
  })
})

describe("name", () => {
  it("has no space at the ends", () => {
    expect(parsed({ name: "  Alex  " })).toEqual({ name: "Alex" })
  })

  it.each(["", "   "])("rejects the name %j", (name) => {
    expect(ok({ name })).toBe(false)
  })

  it("accepts the longest name, and rejects one that is longer", () => {
    expect(ok({ name: "a".repeat(AGENT_NAME_MAX_LENGTH) })).toBe(true)
    expect(ok({ name: "a".repeat(AGENT_NAME_MAX_LENGTH + 1) })).toBe(false)
  })
})

describe("email", () => {
  it("writes the e-mail in small letters, so that the account can log in with it", () => {
    expect(parsed({ email: "  Alex@Example.COM " })).toEqual({ email: "alex@example.com" })
  })

  it.each(["not-an-email", "a@", "@b.com"])("rejects the e-mail %j", (email) => {
    expect(ok({ email })).toBe(false)
  })

  it("rejects an e-mail that is too long", () => {
    expect(ok({ email: "a".repeat(AGENCY_EMAIL_MAX_LENGTH) + "@example.com" })).toBe(false)
  })
})

describe("phone", () => {
  it("accepts a phone with a country code, brackets and hyphens", () => {
    expect(ok({ phone: "+61 (400) 000-000" })).toBe(true)
  })

  it.each(["abc", "123", "0".repeat(31)])("rejects the phone %j", (phone) => {
    expect(ok({ phone })).toBe(false)
  })
})

describe("status", () => {
  it.each(["ACTIVE", "DISABLED"])("accepts %s", (status) => {
    expect(parsed({ status })).toEqual({ status })
  })

  it("reads the status in capitals whatever it was typed in", () => {
    expect(parsed({ status: " disabled " })).toEqual({ status: "DISABLED" })
  })

  it.each(["", "DELETED", "BANNED", "ACTIVE DISABLED"])("rejects the status %j", (status) => {
    expect(ok({ status })).toBe(false)
  })

  it("says what a status must be", () => {
    expect(messages({ status: "DELETED" })).toContain(ACCOUNT_ERROR_STATUS)
  })
})
