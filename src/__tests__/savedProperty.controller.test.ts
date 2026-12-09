import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { NextFunction, Response } from "express"
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js"
import { AppError } from "../lib/AppError.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import { SAVED_ERROR_ID, SAVED_ERROR_PAGE, SAVED_ERROR_PAGE_SIZE } from "../constants/savedProperty.js"

// The service is replaced with a fake, so these tests only cover what the controller does: validating the input, choosing the status
// code, handing the id of the logged-in user to the service and passing errors on. The controller is loaded AFTER the fake is
// registered (see savedProperty.service.test.ts for why).
const mockSave = jest.fn<(userId: number, externalId: string) => Promise<unknown>>()
const mockList = jest.fn<(userId: number, page: { page: number; pageSize: number }) => Promise<unknown>>()
const mockRemove = jest.fn<(userId: number, savedPropertyId: number) => Promise<void>>()

let savedPropertyController: typeof import("../controllers/savedProperty.controller.js").savedPropertyController

beforeAll(async () => {
  jest.doMock("../services/savedProperty.service.js", () => ({
    savedPropertyService: {
      save: (userId: number, externalId: string) => mockSave(userId, externalId),
      list: (userId: number, page: { page: number; pageSize: number }) => mockList(userId, page),
      remove: (userId: number, savedPropertyId: number) => mockRemove(userId, savedPropertyId),
    },
  }))

  const loaded = await import("../controllers/savedProperty.controller.js")
  savedPropertyController = loaded.savedPropertyController
})

beforeEach(() => {
  mockSave.mockReset()
  mockList.mockReset()
  mockRemove.mockReset()
})

function fakeResponse() {
  const res = {
    status: jest.fn<(code: number) => unknown>(),
    json: jest.fn<(body: unknown) => unknown>(),
    send: jest.fn<() => unknown>(),
  }
  // Express chains res.status(...).json(...)
  res.status.mockReturnValue(res)
  res.json.mockReturnValue(res)
  res.send.mockReturnValue(res)
  return res
}

type Handler = (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<unknown>

// The user id is set by the auth middleware as a string, like in a real request
async function call(handler: Handler, request: { body?: unknown; query?: unknown; params?: unknown }, userId = "7") {
  const req = { body: {}, query: {}, params: {}, ...request, userId } as unknown as AuthenticatedRequest
  const res = fakeResponse()
  const next = jest.fn<(err?: unknown) => void>()

  await handler(req, res as unknown as Response, next as unknown as NextFunction)

  return { res, next }
}

const fieldsOf = (res: ReturnType<typeof fakeResponse>) =>
  Object.keys((res.json.mock.calls[0]?.[0] as { errors: object }).errors)

describe("savedPropertyController.save", () => {
  it("answers 201 with the new saved property", async () => {
    mockSave.mockResolvedValue({ created: true, savedProperty: { savedPropertyId: 9 } })

    const { res, next } = await call(savedPropertyController.save, { body: { externalId: "mock-1" } })

    expect(res.status).toHaveBeenCalledWith(201)
    expect(res.json).toHaveBeenCalledWith({ savedProperty: { savedPropertyId: 9 } })
    expect(next).not.toHaveBeenCalled()
  })

  it("answers 200 when the property was already saved, so that saving twice is not an error", async () => {
    mockSave.mockResolvedValue({ created: false, savedProperty: { savedPropertyId: 9 } })

    const { res } = await call(savedPropertyController.save, { body: { externalId: "mock-1" } })

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ savedProperty: { savedPropertyId: 9 } })
  })

  it("saves for the logged-in user, as a number, with the id of the body", async () => {
    mockSave.mockResolvedValue({ created: true, savedProperty: {} })

    await call(savedPropertyController.save, { body: { externalId: "mock-1" } }, "42")

    expect(mockSave).toHaveBeenCalledWith(42, "mock-1")
  })

  it("never takes the user from the body", async () => {
    mockSave.mockResolvedValue({ created: true, savedProperty: {} })

    await call(savedPropertyController.save, { body: { externalId: "mock-1", userId: 1, user_id: 1 } }, "7")

    expect(mockSave).toHaveBeenCalledWith(7, "mock-1")
  })

  it.each([
    ["no body fields", {}],
    ["an empty id", { externalId: "" }],
    ["an id that is not text", { externalId: 5 }],
    ["an id with characters that are not allowed", { externalId: "mock 1/../x" }],
  ])("answers 400 for %s and saves nothing", async (_label, body) => {
    const { res, next } = await call(savedPropertyController.save, { body })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: VALIDATION_ERROR_MESSAGE }))
    expect(fieldsOf(res)).toEqual(["externalId"])
    expect(mockSave).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })

  it("passes the error of the service on (a property that does not exist)", async () => {
    const error = new AppError("Property not found.", 404)
    mockSave.mockRejectedValue(error)

    const { res, next } = await call(savedPropertyController.save, { body: { externalId: "mock-1" } })

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
    expect(res.json).not.toHaveBeenCalled()
  })
})

describe("savedPropertyController.list", () => {
  const RESULT = { savedProperties: [], total: 0, page: 1, pageSize: 20 }

  it("answers 200 with the page, using page 1 and 20 per page when none are asked for", async () => {
    mockList.mockResolvedValue(RESULT)

    const { res } = await call(savedPropertyController.list, { query: {} })

    expect(mockList).toHaveBeenCalledWith(7, { page: 1, pageSize: 20 })
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith(RESULT)
  })

  it("reads page and pageSize from the text of the query", async () => {
    mockList.mockResolvedValue(RESULT)

    await call(savedPropertyController.list, { query: { page: "3", pageSize: "10" } }, "42")

    expect(mockList).toHaveBeenCalledWith(42, { page: 3, pageSize: 10 })
  })

  it.each([
    ["a page of 0", { page: "0" }, SAVED_ERROR_PAGE, "page"],
    ["a page size of 0", { pageSize: "0" }, SAVED_ERROR_PAGE_SIZE, "pageSize"],
    ["a page size above the limit", { pageSize: "51" }, SAVED_ERROR_PAGE_SIZE, "pageSize"],
  ])("answers 400 for %s and lists nothing", async (_label, query, message, field) => {
    const { res } = await call(savedPropertyController.list, { query })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      message: VALIDATION_ERROR_MESSAGE,
      errors: { [field]: [message] },
    })
    expect(mockList).not.toHaveBeenCalled()
  })

  it.each([
    ["page", { page: "abc" }],
    ["pageSize", { pageSize: "abc" }],
  ])("answers 400 for a %s that is not a number and lists nothing", async (field, query) => {
    const { res } = await call(savedPropertyController.list, { query })

    // Only the status and the field are fixed here: the text of the message for a value that is not a number is the one of the
    // validation library, not the one of the project (see the notes of the pull request)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(fieldsOf(res)).toEqual([field])
    expect(mockList).not.toHaveBeenCalled()
  })

  it("passes the error of the service on", async () => {
    const error = new Error("database is down")
    mockList.mockRejectedValue(error)

    const { res, next } = await call(savedPropertyController.list, { query: {} })

    expect(next).toHaveBeenCalledWith(error)
    expect(res.json).not.toHaveBeenCalled()
  })
})

describe("savedPropertyController.remove", () => {
  it("answers 204 with no body", async () => {
    mockRemove.mockResolvedValue(undefined)

    const { res, next } = await call(savedPropertyController.remove, { params: { savedPropertyId: "5" } })

    expect(res.status).toHaveBeenCalledWith(204)
    expect(res.send).toHaveBeenCalledWith()
    expect(res.json).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })

  it("removes the saved property of the logged-in user, both ids as numbers", async () => {
    mockRemove.mockResolvedValue(undefined)

    await call(savedPropertyController.remove, { params: { savedPropertyId: "5" } }, "42")

    expect(mockRemove).toHaveBeenCalledWith(42, 5)
  })

  it.each([["0"], ["-3"], ["1.5"], ["abc"], [" "]])("answers 400 for the id %j and removes nothing", async (id) => {
    const { res } = await call(savedPropertyController.remove, { params: { savedPropertyId: id } })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      message: VALIDATION_ERROR_MESSAGE,
      errors: { savedPropertyId: [SAVED_ERROR_ID] },
    })
    expect(mockRemove).not.toHaveBeenCalled()
  })

  it("passes the error of the service on (one that is not there, or not the user's own)", async () => {
    const error = new AppError("Saved property not found", 404)
    mockRemove.mockRejectedValue(error)

    const { res, next } = await call(savedPropertyController.remove, { params: { savedPropertyId: "5" } })

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
  })
})
