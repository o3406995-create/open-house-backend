import { describe, it, expect } from "@jest/globals"
import { analyticsQuerySchema } from "../validators/agentAnalytics.validator.js"
import { ANALYTICS_ERROR_PERIOD } from "../constants/agentAnalytics.js"

describe("analyticsQuerySchema", () => {
  it("uses six months when no period is given", () => {
    expect(analyticsQuerySchema.parse({})).toEqual({ period: "6m" })
  })

  it.each(["3m", "6m", "1y"])("accepts %j", (period) => {
    expect(analyticsQuerySchema.parse({ period })).toEqual({ period })
  })

  it.each(["", "1m", "12m", "6M", "all", " 6m", "3m "])("rejects %j", (period) => {
    expect(analyticsQuerySchema.safeParse({ period }).success).toBe(false)
  })

  it("says what is allowed when the period is wrong", () => {
    const result = analyticsQuerySchema.safeParse({ period: "2y" })

    expect(result.success).toBe(false)
    expect(JSON.stringify(result.error?.issues)).toContain(ANALYTICS_ERROR_PERIOD)
  })

  it("rejects a period that is given twice", () => {
    expect(analyticsQuerySchema.safeParse({ period: ["3m", "6m"] }).success).toBe(false)
  })

  it("leaves the other keys of the query out", () => {
    expect(analyticsQuerySchema.parse({ period: "3m", page: "2" })).toEqual({ period: "3m" })
  })
})
