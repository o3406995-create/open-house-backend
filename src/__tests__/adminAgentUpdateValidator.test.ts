import { describe, it, expect } from "@jest/globals"
import { updateAdminAgentSchema } from "../validators/adminAgent.validator.js"
import { AGENCY_EMAIL_MAX_LENGTH, AGENT_LICENSE_MAX_LENGTH, AGENT_NAME_MAX_LENGTH } from "../constants/admin.js"
import {
  AGENT_PROFILE_BIO_MAX_LENGTH,
  AGENT_PROFILE_ERROR_AGENCY_BOTH,
  AGENT_PROFILE_ERROR_IMAGE,
  AGENT_PROFILE_ERROR_WEBSITE,
  AGENT_PROFILE_MAX_SERVICE_AREAS,
} from "../constants/agentProfile.js"
import { ACCOUNT_ERROR_STATUS, ADMIN_UPDATE_ERROR_EMPTY } from "../constants/account.js"

const ok = (value: unknown) => updateAdminAgentSchema.safeParse(value).success
const parsed = (value: unknown) => updateAdminAgentSchema.parse(value)
const messages = (value: unknown) => JSON.stringify(updateAdminAgentSchema.safeParse(value).error?.issues)
const fieldErrors = (value: unknown) => updateAdminAgentSchema.safeParse(value).error?.flatten().fieldErrors

const NEW_AGENCY = { name: "Riverside Realty", suburb: "West End", state: "qld", postcode: "4101" }

// One valid value for each field that can be given alone (a new agency is a case of its own)
const ONE_FIELD: [string, unknown][] = [
  ["name", "Alex Agent"],
  ["email", "alex@example.com"],
  ["phone", "0400 000 000"],
  ["status", "DISABLED"],
  ["licenseNumber", "LIC-9"],
  ["contactEmail", "contact@example.com"],
  ["bio", "Hello"],
  ["profileImage", "https://example.com/a.jpg"],
  ["website", "https://agent.example.com"],
  ["serviceAreas", ["Toowong"]],
  ["published", false],
  ["agencyId", 7],
]

const ALL = {
  name: "Alex Agent",
  email: "alex@example.com",
  phone: "0400 000 000",
  status: "DISABLED",
  licenseNumber: "LIC-9",
  contactEmail: "contact@example.com",
  bio: "Hello",
  profileImage: "https://example.com/a.jpg",
  website: "https://agent.example.com",
  serviceAreas: ["Toowong", "4101"],
  published: false,
  agencyId: 7,
}

const NULLABLE = ["phone", "contactEmail", "bio", "profileImage", "website"] as const
const NOT_NULLABLE = ["name", "email", "status", "licenseNumber", "published"] as const

describe("the body", () => {
  it.each(ONE_FIELD)("accepts %s alone and keeps nothing else", (field, value) => {
    expect(parsed({ [field]: value })).toEqual({ [field]: value })
  })

  it("accepts a new agency alone, with the state in capitals", () => {
    expect(parsed({ agency: NEW_AGENCY }).agency?.state).toBe("QLD")
  })

  it("accepts every field at once and answers it as it will be written", () => {
    expect(parsed(ALL)).toEqual(ALL)
  })

  it("rejects an empty body, and says so under body", () => {
    expect(ok({})).toBe(false)
    expect(fieldErrors({})).toEqual({ body: [ADMIN_UPDATE_ERROR_EMPTY] })
  })

  it("rejects a body that has only keys that are not listed", () => {
    expect(ok({ role: "ADMIN", password: "hunter22" })).toBe(false)
    expect(fieldErrors({ role: "ADMIN" })).toEqual({ body: [ADMIN_UPDATE_ERROR_EMPTY] })
  })

  it("drops the keys that are not listed: no role, no password, no ids", () => {
    expect(parsed({ name: "Alex", role: "ADMIN", password: "hunter22", user_id: 1, agent_id: 9 })).toEqual({
      name: "Alex",
    })
  })

  it("names every field that is wrong, and no other", () => {
    const keys = Object.keys(fieldErrors({ name: "", status: "DELETED", bio: "fine" }) ?? {})

    expect(keys.sort()).toEqual(["name", "status"])
  })

  it.each(NOT_NULLABLE)("does not let %s be null", (field) => {
    expect(ok({ [field]: null })).toBe(false)
  })

  it.each(NULLABLE)("lets %s be emptied with null", (field) => {
    expect(parsed({ [field]: null })).toEqual({ [field]: null })
  })

  it.each(NULLABLE)("reads a %s that is only space as null", (field) => {
    expect(parsed({ [field]: "   " })).toEqual({ [field]: null })
  })
})

describe("name and e-mail", () => {
  it("has no space at the ends of the name", () => {
    expect(parsed({ name: "  Alex  " })).toEqual({ name: "Alex" })
  })

  it.each(["", "   "])("rejects the name %j", (name) => {
    expect(ok({ name })).toBe(false)
  })

  it("rejects a name that is too long, and accepts the longest", () => {
    expect(ok({ name: "a".repeat(AGENT_NAME_MAX_LENGTH + 1) })).toBe(false)
    expect(ok({ name: "a".repeat(AGENT_NAME_MAX_LENGTH) })).toBe(true)
  })

  it("writes the e-mail in small letters, so that the agent can log in with it", () => {
    expect(parsed({ email: "  Alex@Example.COM " })).toEqual({ email: "alex@example.com" })
  })

  it.each(["not-an-email", "a@", "@b.com"])("rejects the e-mail %j", (email) => {
    expect(ok({ email })).toBe(false)
  })

  it("rejects an e-mail that is too long", () => {
    expect(ok({ email: "a".repeat(AGENCY_EMAIL_MAX_LENGTH) + "@example.com" })).toBe(false)
  })
})

describe("phone, status and license number", () => {
  it("accepts a phone with a country code, brackets and hyphens", () => {
    expect(ok({ phone: "+61 (400) 000-000" })).toBe(true)
  })

  it.each(["abc", "123", "0".repeat(31)])("rejects the phone %j", (phone) => {
    expect(ok({ phone })).toBe(false)
  })

  it.each(["ACTIVE", "DISABLED"])("accepts the status %s", (status) => {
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

  it("has no space at the ends of the license number", () => {
    expect(parsed({ licenseNumber: " LIC-9 " })).toEqual({ licenseNumber: "LIC-9" })
  })

  it.each(["", "   "])("rejects the license number %j", (licenseNumber) => {
    expect(ok({ licenseNumber })).toBe(false)
  })

  it("rejects a license number that is too long, and accepts the longest", () => {
    expect(ok({ licenseNumber: "a".repeat(AGENT_LICENSE_MAX_LENGTH + 1) })).toBe(false)
    expect(ok({ licenseNumber: "a".repeat(AGENT_LICENSE_MAX_LENGTH) })).toBe(true)
  })
})

describe("the contact e-mail and the bio", () => {
  it("writes the contact e-mail in small letters", () => {
    expect(parsed({ contactEmail: "  Contact@Example.COM " })).toEqual({ contactEmail: "contact@example.com" })
  })

  it.each(["not-an-email", "a@"])("rejects the contact e-mail %j", (contactEmail) => {
    expect(ok({ contactEmail })).toBe(false)
  })

  it("accepts a bio of the longest length, and rejects one that is longer", () => {
    expect(ok({ bio: "a".repeat(AGENT_PROFILE_BIO_MAX_LENGTH) })).toBe(true)
    expect(ok({ bio: "a".repeat(AGENT_PROFILE_BIO_MAX_LENGTH + 1) })).toBe(false)
  })
})

describe.each(["profileImage", "website"] as const)("the web address %s", (field) => {
  it.each(["https://example.com/x?y=1", "http://example.com"])("accepts %j", (value) => {
    expect(ok({ [field]: value })).toBe(true)
  })

  it.each(["javascript:alert(1)", "data:text/html,hi", "ftp://example.com/a", "example.com"])(
    "rejects %j",
    (value) => {
      expect(ok({ [field]: value })).toBe(false)
    },
  )

  it("says what the address must be when it is wrong", () => {
    const expected = field === "profileImage" ? AGENT_PROFILE_ERROR_IMAGE : AGENT_PROFILE_ERROR_WEBSITE

    expect(messages({ [field]: "javascript:alert(1)" })).toContain(expected)
  })
})

describe("the service areas", () => {
  const areas = (count: number) => Array.from({ length: count }, (_unused, index) => `Area ${index}`)

  it("accepts an empty list: it empties the areas", () => {
    expect(parsed({ serviceAreas: [] })).toEqual({ serviceAreas: [] })
  })

  it("accepts the largest number of areas, and rejects more", () => {
    expect(ok({ serviceAreas: areas(AGENT_PROFILE_MAX_SERVICE_AREAS) })).toBe(true)
    expect(ok({ serviceAreas: areas(AGENT_PROFILE_MAX_SERVICE_AREAS + 1) })).toBe(false)
  })

  it("rejects a text that is not a list", () => {
    expect(ok({ serviceAreas: "Toowong" })).toBe(false)
  })

  it.each([["w"], ["410"], [""], [5]])("rejects the list that has %j in it", (item) => {
    expect(ok({ serviceAreas: ["Toowong", item] })).toBe(false)
  })

  it("removes the areas that are there twice and keeps the first spelling", () => {
    expect(parsed({ serviceAreas: ["Toowong", "toowong", " TOOWONG ", "4101", "West   End", "west end"] })).toEqual({
      serviceAreas: ["Toowong", "4101", "West End"],
    })
  })
})

describe("published", () => {
  it.each([true, false])("accepts %s", (value) => {
    expect(parsed({ published: value })).toEqual({ published: value })
  })

  it.each(["true", 1])("rejects %j: only true or false", (value) => {
    expect(ok({ published: value })).toBe(false)
  })
})

describe("the agency", () => {
  it("accepts the id of an agency that exists", () => {
    expect(parsed({ agencyId: 7 })).toEqual({ agencyId: 7 })
  })

  it.each([0, 1.5, "7", 2147483648])("rejects the agency id %j", (agencyId) => {
    expect(ok({ agencyId })).toBe(false)
  })

  it("rejects both an id and a new agency, and says so under agencyId", () => {
    const body = { agencyId: 7, agency: NEW_AGENCY }

    expect(ok(body)).toBe(false)
    expect(fieldErrors(body)).toEqual({ agencyId: [AGENT_PROFILE_ERROR_AGENCY_BOTH] })
  })

  it("rejects a new agency that has no postcode", () => {
    expect(ok({ agency: { name: "Riverside Realty", suburb: "West End", state: "QLD" } })).toBe(false)
  })
})
