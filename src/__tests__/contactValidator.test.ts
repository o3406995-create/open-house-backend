import { describe, it, expect } from "@jest/globals"
import { contactSchema } from "../validators/contact.validator.js"
import { CONTACT_MESSAGE_MAX_LENGTH, CONTACT_NAME_MAX_LENGTH } from "../constants/contact.js"

const VALID = { name: "Test User", email: "test@example.com", message: "Hello" }

function errorKeys(input: unknown): string[] {
  const result = contactSchema.safeParse(input)
  return result.success ? [] : Object.keys(result.error.flatten().fieldErrors).sort()
}

describe("contactSchema", () => {
  it("takes a name, an email and a message, and trims them", () => {
    const result = contactSchema.safeParse({ name: "  Test User ", email: "  Test@Example.COM ", message: "  Hello\nthere  " })

    expect(result.success && result.data).toEqual({ name: "Test User", email: "test@example.com", message: "Hello\nthere" })
  })

  it("names every field that is missing", () => {
    expect(errorKeys({})).toEqual(["email", "message", "name"])
  })

  it.each([["name"], ["message"]])("refuses a %s that is only spaces", (field) => {
    expect(errorKeys({ ...VALID, [field]: "   " })).toEqual([field])
  })

  it.each(["nope", "a@b", "a@example.com, b@example.com"])("refuses the email %j", (email) => {
    expect(errorKeys({ ...VALID, email })).toEqual(["email"])
  })

  it("refuses a name with a line break, which would end the subject of the email", () => {
    expect(errorKeys({ ...VALID, name: "Test\nBcc: x@example.com" })).toEqual(["name"])
  })

  it("keeps the lengths within the limits", () => {
    expect(errorKeys({ ...VALID, name: "a".repeat(CONTACT_NAME_MAX_LENGTH) })).toEqual([])
    expect(errorKeys({ ...VALID, name: "a".repeat(CONTACT_NAME_MAX_LENGTH + 1) })).toEqual(["name"])
    expect(errorKeys({ ...VALID, message: "a".repeat(CONTACT_MESSAGE_MAX_LENGTH) })).toEqual([])
    expect(errorKeys({ ...VALID, message: "a".repeat(CONTACT_MESSAGE_MAX_LENGTH + 1) })).toEqual(["message"])
  })

  it.each([[{ name: 5 }], [{ email: null }], [{ message: ["x"] }]])("refuses a value of the wrong type %j", (change) => {
    expect(errorKeys({ ...VALID, ...change })).toHaveLength(1)
  })
})
