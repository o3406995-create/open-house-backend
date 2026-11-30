import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { NextFunction, Request, Response } from "express"
import { AppError } from "../lib/AppError.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import { AGENT_ERROR_NOT_FOUND } from "../constants/agentDirectory.js"

// The service is replaced with a fake, so these tests only cover what the controller does: reading the id from the
// path, choosing the status code and passing errors on. The controller is loaded AFTER the fake is registered (see
// savedProperty.service.test.ts for why).
const mockGet = jest.fn<(agentId: number) => Promise<unknown>>()

let agentProfileController: typeof import("../controllers/agentProfile.controller.js").agentProfileController

beforeAll(async () => {
  jest.doMock("../services/agentProfile.service.js", () => ({
    agentProfileService: { get: (agentId: number) => mockGet(agentId) },
  }))

  const loaded = await import("../controllers/agentProfile.controller.js")
  agentProfileController = loaded.agentProfileController
})

const RESULT = { agent: { agentId: 7 } }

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

async function get(params: unknown) {
  const req = { params } as unknown as Request
  const res = fakeResponse()
  const next = jest.fn<(err?: unknown) => void>()

  await agentProfileController.get(req, res as unknown as Response, next as unknown as NextFunction)

  return { res, next }
}

describe("agentProfileController.get", () => {
  it("answers 200 with what the service returns", async () => {
    const { res, next } = await get({ id: "7" })

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith(RESULT)
    expect(next).not.toHaveBeenCalled()
  })

  it("hands the id from the path to the service as a number", async () => {
    await get({ id: "7" })

    expect(mockGet).toHaveBeenCalledWith(7)
  })

  it("answers 400 with the message, naming the id, when it is not a positive number", async () => {
    const { res, next } = await get({ id: "abc" })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({ message: VALIDATION_ERROR_MESSAGE, errors: expect.any(Object) })
    expect(Object.keys((res.json.mock.calls[0]?.[0] as { errors: object }).errors)).toEqual(["id"])
    expect(next).not.toHaveBeenCalled()
  })

  it.each(["abc", "0", "-1", "1e2", "07"])("does not call the service for the id %j", async (id) => {
    await get({ id })

    expect(mockGet).not.toHaveBeenCalled()
  })

  it("hands the 404 of the service to next and sends no response", async () => {
    const error = new AppError(AGENT_ERROR_NOT_FOUND, 404)
    mockGet.mockRejectedValue(error)

    const { res, next } = await get({ id: "7" })

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
  })
})
