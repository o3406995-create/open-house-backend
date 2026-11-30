import { describe, it, expect } from "@jest/globals"
import { agentIdParamSchema } from "../validators/agentDirectory.validator.js"
import { AGENT_ERROR_ID } from "../constants/agentDirectory.js"

describe("agentIdParamSchema", () => {
  it.each([
    ["1", 1],
    ["12", 12],
    ["2147483647", 2147483647],
  ])("reads %j as the number %i", (value, expected) => {
    expect(agentIdParamSchema.parse({ id: value })).toEqual({ id: expected })
  })

  it.each(["0", "-1", "abc", "1e2", "07", " 7", "2147483648", ""])("rejects the id %j", (id) => {
    expect(agentIdParamSchema.safeParse({ id }).success).toBe(false)
  })

  it("rejects a missing id", () => {
    expect(agentIdParamSchema.safeParse({}).success).toBe(false)
  })

  it("says what an id must be when it is wrong", () => {
    const result = agentIdParamSchema.safeParse({ id: "abc" })

    expect(JSON.stringify(result.error?.issues)).toContain(AGENT_ERROR_ID)
  })

  it("leaves the other keys out", () => {
    expect(agentIdParamSchema.parse({ id: "7", other: "x" })).toEqual({ id: 7 })
  })
})
