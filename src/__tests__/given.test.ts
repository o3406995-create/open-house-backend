import { describe, it, expect } from "@jest/globals"
import { given } from "../helper/given.js"

describe("given", () => {
  it("keeps the fields that have a value", () => {
    expect(given({ name: "Alex", age: 30 })).toEqual({ name: "Alex", age: 30 })
  })

  it("leaves out the fields that are undefined, and keeps the key out of the answer", () => {
    const result = given({ name: "Alex", phone: undefined })

    expect(result).toEqual({ name: "Alex" })
    expect(Object.keys(result)).toEqual(["name"])
  })

  it("keeps null, false, 0 and an empty text: they are values", () => {
    expect(given({ phone: null, published: false, count: 0, bio: "" })).toEqual({
      phone: null,
      published: false,
      count: 0,
      bio: "",
    })
  })

  it("answers an empty object when nothing has a value", () => {
    expect(given({ name: undefined, phone: undefined })).toEqual({})
  })

  it("does not change the object that it was given", () => {
    const values = { name: "Alex", phone: undefined }

    given(values)

    expect(Object.keys(values)).toEqual(["name", "phone"])
  })
})
