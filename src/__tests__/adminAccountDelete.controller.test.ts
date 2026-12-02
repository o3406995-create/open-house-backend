import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { NextFunction, Request, Response } from "express"
import { AppError } from "../lib/AppError.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import { USER_ERROR_ADMIN_PROTECTED, USER_ERROR_NOT_FOUND } from "../constants/user.js"

// The service is replaced with a fake, so these tests only cover what the controller does: reading the id of the address,
// choosing the status code and passing errors on. The controller is loaded AFTER the fake is registered (see
// savedProperty.service.test.ts for why).
const mockDeleteUser = jest.fn<(userId: number) => Promise<void>>()

let adminAccountDeleteController: typeof import("../controllers/adminAccountDelete.controller.js").adminAccountDeleteController

beforeAll(async () => {
  jest.doMock("../services/userAccount.service.js", () => ({
    userAccountService: { deleteUser: (userId: number) => mockDeleteUser(userId) },
  }))

  const loaded = await import("../controllers/adminAccountDelete.controller.js")
  adminAccountDeleteController = loaded.adminAccountDeleteController
})

const BAD_IDS = ["abc", "0", "-1", "07", "1e2", "2147483648"]

beforeEach(() => {
  mockDeleteUser.mockReset()
  mockDeleteUser.mockResolvedValue(undefined)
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

async function call(params: unknown) {
  const req = { params } as unknown as Request
  const res = fakeResponse()
  const next = jest.fn<(err?: unknown) => void>()

  await adminAccountDeleteController.remove(req, res as unknown as Response, next as unknown as NextFunction)

  return { res, next }
}

const errorKeys = (res: ReturnType<typeof fakeResponse>) =>
  Object.keys((res.json.mock.calls[0]?.[0] as { errors: object }).errors).sort()

describe("adminAccountDeleteController.remove", () => {
  it("answers 204 with no body", async () => {
    const { res, next } = await call({ id: "12" })

    expect(res.status).toHaveBeenCalledWith(204)
    expect(res.send).toHaveBeenCalledTimes(1)
    expect(res.json).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })

  it("asks the service to delete the account with the id of the address, as a number", async () => {
    await call({ id: "12" })

    expect(mockDeleteUser).toHaveBeenCalledTimes(1)
    expect(mockDeleteUser).toHaveBeenCalledWith(12)
  })

  it.each(BAD_IDS)("answers 400 and names the id for %j, and does not call the service", async (id) => {
    const { res, next } = await call({ id })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({ message: VALIDATION_ERROR_MESSAGE, errors: expect.any(Object) })
    expect(errorKeys(res)).toEqual(["id"])
    expect(mockDeleteUser).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })

  it("hands the 403 for an admin to next and sends no response", async () => {
    const error = new AppError(USER_ERROR_ADMIN_PROTECTED, 403)
    mockDeleteUser.mockRejectedValue(error)

    const { res, next } = await call({ id: "12" })

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
    expect(res.send).not.toHaveBeenCalled()
  })

  it("hands the 404 for an account that is not there or is deleted already to next", async () => {
    const error = new AppError(USER_ERROR_NOT_FOUND, 404)
    mockDeleteUser.mockRejectedValue(error)

    const { res, next } = await call({ id: "12" })

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
  })
})
