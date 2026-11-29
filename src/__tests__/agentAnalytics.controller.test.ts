import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { NextFunction, Response } from "express"
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js"
import { AppError } from "../lib/AppError.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import { AGENT_ERROR_NO_PROFILE, AGENT_ERROR_TRACKED_NOT_FOUND } from "../constants/agentProperty.js"
import type { AnalyticsPeriod } from "../constants/agentAnalytics.js"

// The service is replaced with a fake, so these tests only cover what the controller does: validating the id
// in the path and the period in the query, choosing the status code and passing errors on. The controller is
// loaded AFTER the fake is registered (see savedProperty.service.test.ts for why).
const mockGet = jest.fn<(userId: number, trackedId: number, period: AnalyticsPeriod) => Promise<unknown>>()

let agentAnalyticsController: typeof import("../controllers/agentAnalytics.controller.js").agentAnalyticsController

beforeAll(async () => {
  jest.doMock("../services/agentAnalytics.service.js", () => ({
    agentAnalyticsService: {
      get: (userId: number, trackedId: number, period: AnalyticsPeriod) => mockGet(userId, trackedId, period),
    },
  }))

  const loaded = await import("../controllers/agentAnalytics.controller.js")
  agentAnalyticsController = loaded.agentAnalyticsController
})

const RESULT = { trackedId: 12, period: "6m" }

beforeEach(() => {
  mockGet.mockReset()
  mockGet.mockResolvedValue(RESULT)
})

function fakeResponse() {
  const res = {
    status: jest.fn<(code: number) => unknown>(),
    json: jest.fn<(body: unknown) => unknown>(),
  }
  res.status.mockReturnValue(res)
  res.json.mockReturnValue(res)
  return res
}

// The user id is set by the auth middleware as a string, like in a real request
async function get(params: unknown, query: unknown, userId = "7") {
  const req = { userId, params, query } as unknown as AuthenticatedRequest
  const res = fakeResponse()
  const next = jest.fn<(err?: unknown) => void>()

  await agentAnalyticsController.get(req, res as unknown as Response, next as unknown as NextFunction)

  return { res, next }
}

// The names of the fields that the 400 says are wrong
const errorKeys = (res: ReturnType<typeof fakeResponse>) =>
  Object.keys((res.json.mock.calls[0]?.[0] as { errors: object }).errors).sort()

describe("agentAnalyticsController.get", () => {
  it("answers 200 with what the service returns", async () => {
    const { res, next } = await get({ trackedId: "12" }, {})

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith(RESULT)
    expect(next).not.toHaveBeenCalled()
  })

  it("hands the user as a number, the id from the path and the six months of the default to the service", async () => {
    await get({ trackedId: "12" }, {}, "7")

    expect(mockGet).toHaveBeenCalledWith(7, 12, "6m")
  })

  it.each(["3m", "6m", "1y"] as const)("hands the period %s of the query to the service", async (period) => {
    await get({ trackedId: "12" }, { period }, "7")

    expect(mockGet).toHaveBeenCalledWith(7, 12, period)
  })

  it("answers 400 with the message and the period when it is not one of the three", async () => {
    const { res, next } = await get({ trackedId: "12" }, { period: "2y" })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({ message: VALIDATION_ERROR_MESSAGE, errors: expect.any(Object) })
    expect(errorKeys(res)).toEqual(["period"])
    expect(next).not.toHaveBeenCalled()
  })

  it("answers 400 and names the id when it is not a positive number", async () => {
    const { res } = await get({ trackedId: "abc" }, {})

    expect(res.status).toHaveBeenCalledWith(400)
    expect(errorKeys(res)).toEqual(["trackedId"])
  })

  it("names both fields when both are wrong", async () => {
    const { res } = await get({ trackedId: "0" }, { period: "2y" })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(errorKeys(res)).toEqual(["period", "trackedId"])
  })

  it.each([
    ["a period that is not allowed", { trackedId: "12" }, { period: "2y" }],
    ["an id that is not a number", { trackedId: "abc" }, {}],
    ["an id of 0", { trackedId: "0" }, {}],
    ["a period that is given twice", { trackedId: "12" }, { period: ["3m", "6m"] }],
  ])("does not call the service for %s", async (_label, params, query) => {
    await get(params, query)

    expect(mockGet).not.toHaveBeenCalled()
  })

  it.each([
    ["a row that is not found", new AppError(AGENT_ERROR_TRACKED_NOT_FOUND, 404)],
    ["an account with no profile", new AppError(AGENT_ERROR_NO_PROFILE, 409)],
  ])("hands the error for %s to next and sends no response", async (_label, error) => {
    mockGet.mockRejectedValue(error)

    const { res, next } = await get({ trackedId: "12" }, {})

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
  })
})
