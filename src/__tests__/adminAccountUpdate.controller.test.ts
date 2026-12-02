import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { NextFunction, Request, Response } from "express"
import { AppError } from "../lib/AppError.js"
import { ADMIN_UPDATE_ERROR_EMPTY } from "../constants/account.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import type { UpdateAccountInput } from "../validators/accountUpdate.validator.js"

// The service is replaced with a fake, so these tests only cover what the controller does: reading the id of the address and
// the body, choosing the status code and passing errors on. The controller is loaded AFTER the fake is registered (see
// savedProperty.service.test.ts for why).
const mockUpdate = jest.fn<(userId: number, input: UpdateAccountInput) => Promise<unknown>>()

let adminAccountUpdateController: typeof import("../controllers/adminAccountUpdate.controller.js").adminAccountUpdateController

beforeAll(async () => {
  jest.doMock("../services/adminAccountUpdate.service.js", () => ({
    adminAccountUpdateService: { update: (userId: number, input: UpdateAccountInput) => mockUpdate(userId, input) },
  }))

  const loaded = await import("../controllers/adminAccountUpdate.controller.js")
  adminAccountUpdateController = loaded.adminAccountUpdateController
})

const RESULT = { account: { userId: 12 } }
const BAD_IDS = ["abc", "0", "-1", "07", "1e2", "2147483648"]

beforeEach(() => {
  mockUpdate.mockReset()
  mockUpdate.mockResolvedValue(RESULT)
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

async function call(params: unknown, body?: unknown) {
  const req = { params, body } as unknown as Request
  const res = fakeResponse()
  const next = jest.fn<(err?: unknown) => void>()

  await adminAccountUpdateController.update(req, res as unknown as Response, next as unknown as NextFunction)

  return { res, next }
}

const errorsOf = (res: ReturnType<typeof fakeResponse>) => (res.json.mock.calls[0]?.[0] as { errors: object }).errors
const errorKeys = (res: ReturnType<typeof fakeResponse>) => Object.keys(errorsOf(res)).sort()

describe("adminAccountUpdateController.update", () => {
  it("answers 200 with what the service returns", async () => {
    const { res, next } = await call({ id: "12" }, { name: "Blair" })

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith(RESULT)
    expect(next).not.toHaveBeenCalled()
  })

  it("hands the id as a number and the body as it was checked to the service: cleaned, in capitals, without the keys that are not listed", async () => {
    await call(
      { id: "12" },
      { email: "  Blair@Example.COM ", status: "disabled", role: "ADMIN", password: "hunter22" },
    )

    expect(mockUpdate).toHaveBeenCalledTimes(1)
    expect(mockUpdate).toHaveBeenCalledWith(12, { email: "blair@example.com", status: "DISABLED" })
  })

  it.each(BAD_IDS)("answers 400 and names the id for %j, and does not call the service", async (id) => {
    const { res, next } = await call({ id }, { name: "Blair" })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({ message: VALIDATION_ERROR_MESSAGE, errors: expect.any(Object) })
    expect(errorKeys(res)).toEqual(["id"])
    expect(mockUpdate).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })

  it("checks the id before the body: with both wrong, only the id is named", async () => {
    const { res } = await call({ id: "abc" }, {})

    expect(errorKeys(res)).toEqual(["id"])
  })

  it("answers 400 and says to give a field when the body is empty", async () => {
    const { res, next } = await call({ id: "12" }, {})

    expect(res.status).toHaveBeenCalledWith(400)
    expect(errorsOf(res)).toEqual({ body: [ADMIN_UPDATE_ERROR_EMPTY] })
    expect(mockUpdate).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })

  it("answers the same 400 when the body has only keys that are not listed: no role and no password can be set here", async () => {
    const { res } = await call({ id: "12" }, { role: "ADMIN", password: "hunter22" })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(errorsOf(res)).toEqual({ body: [ADMIN_UPDATE_ERROR_EMPTY] })
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it("answers 400 when there is no body at all", async () => {
    const { res } = await call({ id: "12" }, undefined)

    expect(res.status).toHaveBeenCalledWith(400)
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it("names only the status when it is not valid", async () => {
    const { res } = await call({ id: "12" }, { name: "Blair", status: "DELETED" })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(errorKeys(res)).toEqual(["status"])
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it("hands an error of the service to next and sends no response", async () => {
    const error = new AppError("Email is already registered.", 409)
    mockUpdate.mockRejectedValue(error)

    const { res, next } = await call({ id: "12" }, { name: "Blair" })

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
  })
})
