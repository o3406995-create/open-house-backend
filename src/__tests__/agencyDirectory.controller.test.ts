import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { NextFunction, Request, Response } from "express"
import { AppError } from "../lib/AppError.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import type { ListAgenciesInput } from "../validators/agency.validator.js"

// The service is replaced with a fake, so these tests only cover what the controller does: reading the area and
// the page from the query, choosing the status code and passing errors on. The controller is loaded AFTER the
// fake is registered (see savedProperty.service.test.ts for why).
const mockList = jest.fn<(input: ListAgenciesInput) => Promise<unknown>>()

let agencyDirectoryController: typeof import("../controllers/agencyDirectory.controller.js").agencyDirectoryController

beforeAll(async () => {
  jest.doMock("../services/agencyDirectory.service.js", () => ({
    agencyDirectoryService: { list: (input: ListAgenciesInput) => mockList(input) },
  }))

  const loaded = await import("../controllers/agencyDirectory.controller.js")
  agencyDirectoryController = loaded.agencyDirectoryController
})

const RESULT = { agencies: [], total: 0, page: 1, pageSize: 20 }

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

async function list(query: unknown) {
  const req = { query } as unknown as Request
  const res = fakeResponse()
  const next = jest.fn<(err?: unknown) => void>()

  await agencyDirectoryController.list(req, res as unknown as Response, next as unknown as NextFunction)

  return { res, next }
}

// The names of the fields that the 400 says are wrong
const errorKeys = (res: ReturnType<typeof fakeResponse>) =>
  Object.keys((res.json.mock.calls[0]?.[0] as { errors: object }).errors).sort()

describe("agencyDirectoryController.list", () => {
  it("answers 200 with what the service returns", async () => {
    const { res, next } = await list({ area: "4101" })

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith(RESULT)
    expect(next).not.toHaveBeenCalled()
  })

  it("hands the postcode, the first page and 20 to a page to the service", async () => {
    await list({ area: "4101" })

    expect(mockList).toHaveBeenCalledWith({
      area: { kind: "postcode", postcode: "4101" },
      page: 1,
      pageSize: 20,
    })
  })

  it("hands a suburb as the beginning of a name, and the page that was asked for", async () => {
    await list({ area: "  West   End ", page: "2", pageSize: "10" })

    expect(mockList).toHaveBeenCalledWith({
      area: { kind: "suburb", prefix: "west end" },
      page: 2,
      pageSize: 10,
    })
  })

  it("answers 400 with the message, naming the area, when it is missing", async () => {
    const { res, next } = await list({})

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({ message: VALIDATION_ERROR_MESSAGE, errors: expect.any(Object) })
    expect(errorKeys(res)).toEqual(["area"])
    expect(next).not.toHaveBeenCalled()
  })

  it("answers 400 and names the area when it is not a suburb or a postcode", async () => {
    const { res } = await list({ area: "410" })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(errorKeys(res)).toEqual(["area"])
  })

  it("answers 400 and names the page when it is not a positive number", async () => {
    const { res } = await list({ area: "4101", page: "0" })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(errorKeys(res)).toEqual(["page"])
  })

  it("names both fields when both are wrong", async () => {
    const { res } = await list({ area: "w", pageSize: "51" })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(errorKeys(res)).toEqual(["area", "pageSize"])
  })

  it.each([
    ["no area", {}],
    ["an area that is too short", { area: "w" }],
    ["digits that are not a postcode", { area: "410" }],
    ["an area that is given twice", { area: ["4101", "4000"] }],
    ["a page of 0", { area: "4101", page: "0" }],
  ])("does not call the service for %s", async (_label, query) => {
    await list(query)

    expect(mockList).not.toHaveBeenCalled()
  })

  it("hands an error of the service to next and sends no response", async () => {
    const error = new AppError("boom", 500)
    mockList.mockRejectedValue(error)

    const { res, next } = await list({ area: "4101" })

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
  })
})
