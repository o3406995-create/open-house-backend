import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { NextFunction, Request, Response } from "express"
import { AppError } from "../lib/AppError.js"
import { AGENT_ERROR_NOT_FOUND } from "../constants/agentDirectory.js"
import { ADMIN_UPDATE_ERROR_EMPTY } from "../constants/account.js"
import { AGENT_PROFILE_ERROR_AGENCY_BOTH } from "../constants/agentProfile.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import type { UpdateAdminAgentInput } from "../validators/adminAgent.validator.js"

// The service is replaced with a fake, so these tests only cover what the controller does: reading the id of the address and
// the body, choosing the status code and passing errors on. The controller is loaded AFTER the fake is registered (see
// savedProperty.service.test.ts for why).
const mockGet = jest.fn<(agentId: number) => Promise<unknown>>()
const mockUpdate = jest.fn<(agentId: number, input: UpdateAdminAgentInput) => Promise<unknown>>()
const mockRemove = jest.fn<(agentId: number) => Promise<void>>()

let adminAgentController: typeof import("../controllers/adminAgent.controller.js").adminAgentController

beforeAll(async () => {
  jest.doMock("../services/adminAgent.service.js", () => ({
    adminAgentService: {
      get: (agentId: number) => mockGet(agentId),
      update: (agentId: number, input: UpdateAdminAgentInput) => mockUpdate(agentId, input),
      remove: (agentId: number) => mockRemove(agentId),
    },
  }))

  const loaded = await import("../controllers/adminAgent.controller.js")
  adminAgentController = loaded.adminAgentController
})

const RESULT = { agent: { agentId: 5 } }
const NEW_AGENCY = { name: "Riverside Realty", suburb: "West End", state: "QLD", postcode: "4101" }
const BAD_IDS = ["abc", "0", "-1", "07", "1e2", "2147483648"]

beforeEach(() => {
  mockGet.mockReset()
  mockUpdate.mockReset()
  mockGet.mockResolvedValue(RESULT)
  mockUpdate.mockResolvedValue(RESULT)
  mockRemove.mockReset()
  mockRemove.mockResolvedValue(undefined)
})

function fakeResponse() {
  const res = {
    status: jest.fn<(code: number) => unknown>(),
    json: jest.fn<(body: unknown) => unknown>(),
    send: jest.fn<() => unknown>(),
  }
  res.status.mockReturnValue(res)
  res.json.mockReturnValue(res)
  res.send.mockReturnValue(res)
  return res
}

async function call(method: "get" | "update" | "remove", params: unknown, body?: unknown) {
  const req = { params, body } as unknown as Request
  const res = fakeResponse()
  const next = jest.fn<(err?: unknown) => void>()

  await adminAgentController[method](req, res as unknown as Response, next as unknown as NextFunction)

  return { res, next }
}

const errorsOf = (res: ReturnType<typeof fakeResponse>) => (res.json.mock.calls[0]?.[0] as { errors: object }).errors
const errorKeys = (res: ReturnType<typeof fakeResponse>) => Object.keys(errorsOf(res)).sort()

describe("adminAgentController.get", () => {
  it("answers 200 with what the service returns", async () => {
    const { res, next } = await call("get", { id: "5" })

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith(RESULT)
    expect(next).not.toHaveBeenCalled()
  })

  it("asks for the agent with the id of the address, as a number", async () => {
    await call("get", { id: "5" })

    expect(mockGet).toHaveBeenCalledWith(5)
  })

  it.each(BAD_IDS)("answers 400 and names the id for %j, and does not call the service", async (id) => {
    const { res, next } = await call("get", { id })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({ message: VALIDATION_ERROR_MESSAGE, errors: expect.any(Object) })
    expect(errorKeys(res)).toEqual(["id"])
    expect(mockGet).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })

  it("hands an error of the service to next and sends no response", async () => {
    const error = new AppError(AGENT_ERROR_NOT_FOUND, 404)
    mockGet.mockRejectedValue(error)

    const { res, next } = await call("get", { id: "5" })

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
  })
})

describe("adminAgentController.update", () => {
  it("answers 200 with what the service returns", async () => {
    const { res, next } = await call("update", { id: "5" }, { name: "Blair" })

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith(RESULT)
    expect(next).not.toHaveBeenCalled()
  })

  it("hands the id and the body as it was checked to the service: cleaned, without the duplicates, without the keys that are not listed", async () => {
    await call(
      "update",
      { id: "5" },
      {
        email: "  Blair@Example.COM ",
        serviceAreas: ["Toowong", "toowong", "4101"],
        role: "ADMIN",
        password: "hunter22",
      },
    )

    expect(mockUpdate).toHaveBeenCalledTimes(1)
    expect(mockUpdate).toHaveBeenCalledWith(5, { email: "blair@example.com", serviceAreas: ["Toowong", "4101"] })
  })

  it.each(["abc", "0", "2147483648"])("answers 400 and names the id for %j, and does not call the service", async (id) => {
    const { res } = await call("update", { id }, { name: "Blair" })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(errorKeys(res)).toEqual(["id"])
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it("checks the id before the body: with both wrong, only the id is named", async () => {
    const { res } = await call("update", { id: "abc" }, {})

    expect(errorKeys(res)).toEqual(["id"])
  })

  it("answers 400 and says to give a field when the body is empty", async () => {
    const { res, next } = await call("update", { id: "5" }, {})

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({ message: VALIDATION_ERROR_MESSAGE, errors: expect.any(Object) })
    expect(errorsOf(res)).toEqual({ body: [ADMIN_UPDATE_ERROR_EMPTY] })
    expect(mockUpdate).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })

  it("answers the same 400 when the body has only keys that are not listed: no role and no password can be set here", async () => {
    const { res } = await call("update", { id: "5" }, { role: "ADMIN", password: "hunter22" })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(errorsOf(res)).toEqual({ body: [ADMIN_UPDATE_ERROR_EMPTY] })
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it("answers 400 when there is no body at all", async () => {
    const { res } = await call("update", { id: "5" }, undefined)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it("names only the status when it is not valid", async () => {
    const { res } = await call("update", { id: "5" }, { name: "Blair", status: "DELETED" })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(errorKeys(res)).toEqual(["status"])
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it("names the agency when both an id and a new agency are given", async () => {
    const { res } = await call("update", { id: "5" }, { agencyId: 7, agency: NEW_AGENCY })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(errorsOf(res)).toEqual({ agencyId: [AGENT_PROFILE_ERROR_AGENCY_BOTH] })
  })

  it("hands an error of the service to next and sends no response", async () => {
    const error = new AppError("Email is already registered.", 409)
    mockUpdate.mockRejectedValue(error)

    const { res, next } = await call("update", { id: "5" }, { name: "Blair" })

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
  })
})

describe("adminAgentController.remove", () => {
  it("answers 204 with no body", async () => {
    const { res, next } = await call("remove", { id: "5" })

    expect(res.status).toHaveBeenCalledWith(204)
    expect(res.send).toHaveBeenCalledTimes(1)
    expect(res.json).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })

  it("asks the service to delete the agent with the id of the address, as a number", async () => {
    await call("remove", { id: "5" })

    expect(mockRemove).toHaveBeenCalledTimes(1)
    expect(mockRemove).toHaveBeenCalledWith(5)
  })

  it.each(BAD_IDS)("answers 400 and names the id for %j, and does not call the service", async (id) => {
    const { res, next } = await call("remove", { id })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({ message: VALIDATION_ERROR_MESSAGE, errors: expect.any(Object) })
    expect(errorKeys(res)).toEqual(["id"])
    expect(mockRemove).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })

  it("hands an error of the service to next and sends no response", async () => {
    const error = new AppError(AGENT_ERROR_NOT_FOUND, 404)
    mockRemove.mockRejectedValue(error)

    const { res, next } = await call("remove", { id: "5" })

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
    expect(res.send).not.toHaveBeenCalled()
  })
})
