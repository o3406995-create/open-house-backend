import { describe, it, expect } from "@jest/globals"
import { updateAgentProfileSchema } from "../validators/agentProfile.validator.js"
import {
  AGENT_PROFILE_BIO_MAX_LENGTH,
  AGENT_PROFILE_ERROR_IMAGE,
  AGENT_PROFILE_ERROR_WEBSITE,
  AGENT_PROFILE_MAX_SERVICE_AREAS,
  AGENT_PROFILE_URL_MAX_LENGTH,
} from "../constants/agentProfile.js"
import { AGENCY_EMAIL_MAX_LENGTH, AGENT_NAME_MAX_LENGTH } from "../constants/admin.js"

const VALID = {
  name: "Alex Agent",
  phone: "0400 000 000",
  contactEmail: "contact@example.com",
  bio: "Hello",
  profileImage: "https://example.com/a.jpg",
  website: "https://agent.example.com",
  serviceAreas: ["Toowong", "4101"],
  published: true,
}

type Body = Record<string, unknown>

const body = (extra: Body = {}): Body => ({ ...VALID, ...extra })
const without = (key: string): Body => {
  const copy: Body = { ...VALID }
  delete copy[key]
  return copy
}
const ok = (value: unknown) => updateAgentProfileSchema.safeParse(value).success
const parsed = (value: unknown) => updateAgentProfileSchema.parse(value)
const messages = (value: unknown) => JSON.stringify(updateAgentProfileSchema.safeParse(value).error?.issues)

const TEXT_FIELDS = ["phone", "contactEmail", "bio", "profileImage", "website"] as const
const WEB_FIELDS = ["profileImage", "website"] as const

describe("the whole body", () => {
  it("accepts a full body and answers it as it will be written", () => {
    expect(parsed(VALID)).toEqual(VALID)
  })

  it.each(Object.keys(VALID))("rejects a body without %s: a field that is left out would empty the profile", (key) => {
    expect(ok(without(key))).toBe(false)
  })

  it("drops the keys that are not listed", () => {
    expect(parsed(body({ role: "ADMIN", user_id: 1, license_number: "X", agent_id: 9 }))).toEqual(VALID)
  })
})

describe("name", () => {
  it("has no space at the ends", () => {
    expect(parsed(body({ name: "  Alex  " })).name).toBe("Alex")
  })

  it.each(["", "   "])("rejects the name %j", (name) => {
    expect(ok(body({ name }))).toBe(false)
  })

  it("rejects a name that is too long", () => {
    expect(ok(body({ name: "a".repeat(AGENT_NAME_MAX_LENGTH + 1) }))).toBe(false)
  })

  it("accepts a name of the longest length", () => {
    expect(ok(body({ name: "a".repeat(AGENT_NAME_MAX_LENGTH) }))).toBe(true)
  })
})

describe("the texts that may be left out", () => {
  it.each(TEXT_FIELDS)("answers null for %s when it is null", (field) => {
    expect(parsed(body({ [field]: null }))[field]).toBeNull()
  })

  it.each(TEXT_FIELDS)("answers null for %s when it is only space", (field) => {
    expect(parsed(body({ [field]: "   " }))[field]).toBeNull()
  })

  it("accepts a phone with a country code, brackets and hyphens", () => {
    expect(ok(body({ phone: "+61 (400) 000-000" }))).toBe(true)
  })

  it.each(["abc", "123", "0".repeat(31)])("rejects the phone %j", (phone) => {
    expect(ok(body({ phone }))).toBe(false)
  })

  it("writes the contact e-mail in small letters", () => {
    expect(parsed(body({ contactEmail: "  Contact@Example.COM " })).contactEmail).toBe("contact@example.com")
  })

  it.each(["not-an-email", "a@", "@b.com"])("rejects the contact e-mail %j", (contactEmail) => {
    expect(ok(body({ contactEmail }))).toBe(false)
  })

  it("rejects a contact e-mail that is too long", () => {
    expect(ok(body({ contactEmail: "a".repeat(AGENCY_EMAIL_MAX_LENGTH) + "@example.com" }))).toBe(false)
  })

  it("has no space at the ends of the bio", () => {
    expect(parsed(body({ bio: " Hello " })).bio).toBe("Hello")
  })

  it("accepts a bio of the longest length", () => {
    expect(ok(body({ bio: "a".repeat(AGENT_PROFILE_BIO_MAX_LENGTH) }))).toBe(true)
  })

  it("rejects a bio that is too long", () => {
    expect(ok(body({ bio: "a".repeat(AGENT_PROFILE_BIO_MAX_LENGTH + 1) }))).toBe(false)
  })
})

describe("the web addresses (the picture and the website)", () => {
  const BAD_ADDRESSES = [
    "javascript:alert(1)",
    "data:text/html,hi",
    "ftp://example.com/a",
    "example.com",
    "//example.com/a",
    "https://",
  ]
  const BAD_CASES = WEB_FIELDS.flatMap((field) => BAD_ADDRESSES.map((value) => [field, value] as const))

  it.each(WEB_FIELDS)("accepts an https address for %s", (field) => {
    expect(parsed(body({ [field]: "https://example.com/x?y=1" }))[field]).toBe("https://example.com/x?y=1")
  })

  it.each(WEB_FIELDS)("accepts an http address for %s", (field) => {
    expect(ok(body({ [field]: "http://example.com" }))).toBe(true)
  })

  it.each(BAD_CASES)("rejects %s = %j", (field, value) => {
    expect(ok(body({ [field]: value }))).toBe(false)
  })

  it.each(WEB_FIELDS)("rejects an address that is too long for %s", (field) => {
    expect(ok(body({ [field]: "https://example.com/" + "a".repeat(AGENT_PROFILE_URL_MAX_LENGTH) }))).toBe(false)
  })

  it.each([
    ["profileImage", AGENT_PROFILE_ERROR_IMAGE],
    ["website", AGENT_PROFILE_ERROR_WEBSITE],
  ])("says what %s must be when it is wrong", (field, message) => {
    expect(messages(body({ [field]: "javascript:alert(1)" }))).toContain(message)
  })
})

describe("the service areas", () => {
  const areas = (count: number) => Array.from({ length: count }, (_unused, index) => `Area ${index}`)

  it("accepts an empty list: it empties the areas", () => {
    expect(parsed(body({ serviceAreas: [] })).serviceAreas).toEqual([])
  })

  it("accepts the largest number of areas", () => {
    expect(ok(body({ serviceAreas: areas(AGENT_PROFILE_MAX_SERVICE_AREAS) }))).toBe(true)
  })

  it("rejects more areas than that", () => {
    expect(ok(body({ serviceAreas: areas(AGENT_PROFILE_MAX_SERVICE_AREAS + 1) }))).toBe(false)
  })

  it("rejects a text that is not a list", () => {
    expect(ok(body({ serviceAreas: "Toowong" }))).toBe(false)
  })

  it.each([["w"], ["410"], [""], [5]])("rejects the list that has %j in it", (item) => {
    expect(ok(body({ serviceAreas: ["Toowong", item] }))).toBe(false)
  })

  it("removes the areas that are there twice and keeps the first spelling", () => {
    expect(
      parsed(body({ serviceAreas: ["Toowong", "toowong", " TOOWONG ", "4101", "West   End", "west end"] })).serviceAreas,
    ).toEqual(["Toowong", "4101", "West End"])
  })
})

describe("published", () => {
  it.each([true, false])("accepts %s", (published) => {
    expect(parsed(body({ published })).published).toBe(published)
  })

  it.each(["true", 1, null])("rejects %j: only true or false", (published) => {
    expect(ok(body({ published }))).toBe(false)
  })
})

describe("the agency", () => {
  const NEW_AGENCY = { name: "Riverside Realty", suburb: "West End", state: "qld", postcode: "4101" }

  it("keeps the agency as it is when neither is given", () => {
    const result = parsed(VALID)

    expect(result.agencyId).toBeUndefined()
    expect(result.agency).toBeUndefined()
  })

  it("accepts the id of an agency that exists", () => {
    expect(parsed(body({ agencyId: 7 })).agencyId).toBe(7)
  })

  it("accepts a new agency, with the state in capitals", () => {
    expect(parsed(body({ agency: NEW_AGENCY })).agency?.state).toBe("QLD")
  })

  it("rejects both an id and a new agency", () => {
    expect(ok(body({ agencyId: 7, agency: NEW_AGENCY }))).toBe(false)
  })

  it.each([0, 1.5, "7", 2147483648])("rejects the agency id %j", (agencyId) => {
    expect(ok(body({ agencyId }))).toBe(false)
  })

  it("rejects a new agency that has no postcode", () => {
    expect(ok(body({ agency: { name: "Riverside Realty", suburb: "West End", state: "QLD" } }))).toBe(false)
  })
})
