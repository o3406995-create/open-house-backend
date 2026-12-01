import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { NextFunction, Response } from "express"
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js"
import { AppError } from "../lib/AppError.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import { AGENT_ERROR_NO_PROFILE } from "../constants/agentProperty.js"
import type { UpdateAgentProfileInput } from "../validators/agentProfile.validator.js"

// The service is replaced with a fake, so these tests only cover what the controller does: taking the account from the
// login, reading and checking the body, choosing the status code and passing errors on. The controller is loaded AFTER
// the fake is registered (see savedProperty.service.test.ts for why).
const mockGet = jest.fn<(userId: number) => Promise<unknown>>()
const mockUpdate = jest.fn<(userId: number, input: UpdateAgentProfileInput) => Promise<unknown>>()

let agentProfileEditController: typeof import("../controllers/agentProfileEdit.controller.js").agentProfileEditController

beforeAll(async () => {
  jest.doMock("../services/agentProfileEdit.service.js", () => ({
    agentProfileEditService: {
      get: (userId: number) => mockGet(userId),
      update: (userId: number, input: UpdateAgentProfileInput) => mockUpdate(userId, input),
    },
  }))

  const loaded = await import("../controllers/agentProfileEdit.controller.js")
  agentProfileEditController = loaded.agentProfileEditController
})

const RESULT = { profile: { agentId: 5 } }

const BODY = {
  name: "Alex Agent",
  phone: "0400 000 000",
  contactEmail: "contact@example.com",
  bio: "Hello",
  profileImage: "https://example.com/a.jpg",
  website: "https://agent.example.com",
  serviceAreas: ["Toowong", "4101"],
  published: true,
}

const NEW_AGENCY = { name: "Riverside Realty", suburb: "West End", state: "QLD", postcode: "4101" }

beforeEach(() => {
  mockGet.mockReset()
  mockUpdate.mockReset()
  mockGet.mockResolvedValue(RESULT)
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

async function call(method: "get" | "update", body?: unknown) {
  const req = { userId: "7", body } as unknown as AuthenticatedRequest
  const res = fakeResponse()
  const next = jest.fn<(err?: unknown) => void>()

  await agentProfileEditController[method](req, res as unknown as Response, next as unknown as NextFunction)

  return { res, next }
}

// The names of the fields that the 400 says are wrong
const errorKeys = (res: ReturnType<typeof fakeResponse>) =>
  Object.keys((res.json.mock.calls[0]?.[0] as { errors: object }).errors).sort()

describe("agentProfileEditController.get", () => {
  it("answers 200 with what the service returns", async () => {
    const { res, next } = await call("get")

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith(RESULT)
    expect(next).not.toHaveBeenCalled()
  })

  it("asks for the profile of the account that is logged in, as a number", async () => {
    await call("get")

    expect(mockGet).toHaveBeenCalledWith(7)
  })

  it("hands an error of the service to next and sends no response", async () => {
    const error = new AppError(AGENT_ERROR_NO_PROFILE, 409)
    mockGet.mockRejectedValue(error)

    const { res, next } = await call("get")

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
  })
})

describe("agentProfileEditController.update", () => {
  it("answers 200 with what the service returns", async () => {
    const { res, next } = await call("update", BODY)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith(RESULT)
    expect(next).not.toHaveBeenCalled()
  })

  it("hands the account and the body as it was checked to the service: cleaned, without the duplicates, without the keys that are not listed", async () => {
    await call("update", {
      ...BODY,
      contactEmail: "  Contact@Example.COM ",
      serviceAreas: ["Toowong", "toowong", "4101"],
      role: "ADMIN",
    })

    expect(mockUpdate).toHaveBeenCalledTimes(1)
    expect(mockUpdate).toHaveBeenCalledWith(7, {
      ...BODY,
      contactEmail: "contact@example.com",
      serviceAreas: ["Toowong", "4101"],
    })
  })

  it("answers 400 with the message and names every field that is missing when the body is empty", async () => {
    const { res, next } = await call("update", {})

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({ message: VALIDATION_ERROR_MESSAGE, errors: expect.any(Object) })
    expect(errorKeys(res)).toEqual(
      expect.arrayContaining([
        "bio",
        "contactEmail",
        "name",
        "phone",
        "profileImage",
        "published",
        "serviceAreas",
        "website",
      ]),
    )
    expect(errorKeys(res)).not.toContain("agencyId")
    expect(next).not.toHaveBeenCalled()
  })

  it("answers 400 and names only the website when it is a javascript: link", async () => {
    const { res } = await call("update", { ...BODY, website: "javascript:alert(1)" })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(errorKeys(res)).toEqual(["website"])
  })

  it("answers 400 and names the agency when both an id and a new agency are given", async () => {
    const { res } = await call("update", { ...BODY, agencyId: 7, agency: NEW_AGENCY })

    expect(res.status).toHaveBeenCalledWith(400)
    expect(errorKeys(res)).toEqual(["agencyId"])
  })

  it.each([
    ["no body at all", undefined],
    ["an empty body", {}],
    ["a body without published", { ...BODY, published: undefined }],
    ["a javascript: website", { ...BODY, website: "javascript:alert(1)" }],
    ["both an agency id and a new agency", { ...BODY, agencyId: 7, agency: NEW_AGENCY }],
  ])("does not call the service for %s", async (_label, body) => {
    await call("update", body)

    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it("hands an error of the service to next and sends no response", async () => {
    const error = new AppError(AGENT_ERROR_NO_PROFILE, 409)
    mockUpdate.mockRejectedValue(error)

    const { res, next } = await call("update", BODY)

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
  })
})
