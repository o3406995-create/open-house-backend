import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { NextFunction, Request, Response } from "express"
import { AppError } from "../lib/AppError.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import { ACCOUNT_LIST_DEFAULT_PAGE_SIZE } from "../constants/account.js"
import type { ListAccountsInput } from "../validators/accountList.validator.js"

// The service is replaced with a fake, so these tests only cover what the controller does: reading the query, choosing the
// status code and passing errors on. The controller is loaded AFTER the fake is registered (see
// savedProperty.service.test.ts for why).
const mockList = jest.fn<(input: ListAccountsInput) => Promise<unknown>>()

let adminAccountController: typeof import("../controllers/adminAccount.controller.js").adminAccountController

beforeAll(async () => {
  jest.doMock("../services/adminAccount.service.js", () => ({
    adminAccountService: { list: (input: ListAccountsInput) => mockList(input) },
  }))

  const loaded = await import("../controllers/adminAccount.controller.js")
  adminAccountController = loaded.adminAccountController
})

const RESULT = { accounts: [], total: 0, page: 1, pageSize: 20 }

beforeEach(() => {
  mockList.mockReset()
  mockList.mockResolvedValue(RESULT)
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

async function call(query: unknown) {
  const req = { query } as unknown as Request
  const res = fakeResponse()
  const next = jest.fn<(err?: unknown) => void>()

  await adminAccountController.list(req, res as unknown as Response, next as unknown as NextFunction)

  return { res, next }
}

const errorKeys = (res: ReturnType<typeof fakeResponse>) =>
  Object.keys((res.json.mock.calls[0]?.[0] as { errors: object }).errors).sort()

describe("adminAccountController.list", () => {
  it("answers 200 with what the service returns", async () => {
    const { res, next } = await call({})

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith(RESULT)
    expect(next).not.toHaveBeenCalled()
  })

  it("hands the first page of the default size to the service when the query is empty", async () => {
    await call({})

    expect(mockList).toHaveBeenCalledTimes(1)
    expect(mockList).toHaveBeenCalledWith({ page: 1, pageSize: ACCOUNT_LIST_DEFAULT_PAGE_SIZE })
  })

  it("hands the query as it was checked to the service: the numbers as numbers, the role in capitals, no space around the search", async () => {
    await call({ q: "  alex ", role: "agent", status: "disabled", page: "2", pageSize: "10" })

    expect(mockList).toHaveBeenCalledWith({ q: "alex", role: "AGENT", status: "DISABLED", page: 2, pageSize: 10 })
  })

  it("drops what is not listed: no id, no password", async () => {
    await call({ role: "USER", password: "hunter22", user_id: "1" })

    expect(mockList).toHaveBeenCalledWith({ role: "USER", page: 1, pageSize: ACCOUNT_LIST_DEFAULT_PAGE_SIZE })
  })

  it.each([
    ["page", "0"],
    ["page", "abc"],
    ["pageSize", "51"],
    ["q", ""],
    ["status", "DELETED"],
    ["role", "ADMIN"],
  ])("answers 400 and names %s for %j, and does not call the service", async (key, value) => {
    const { res, next } = await call({ [key]: value })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({ message: VALIDATION_ERROR_MESSAGE, errors: expect.any(Object) })
    expect(errorKeys(res)).toEqual([key])
    expect(mockList).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })

  it("names every parameter that is wrong, and no other", async () => {
    const { res } = await call({ q: "", status: "DELETED", page: "0", role: "USER" })

    expect(errorKeys(res)).toEqual(["page", "q", "status"])
  })

  it("hands an error of the service to next and sends no response", async () => {
    const error = new AppError("boom", 500)
    mockList.mockRejectedValue(error)

    const { res, next } = await call({})

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
  })
})
