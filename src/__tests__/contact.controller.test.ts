import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { NextFunction, Request, Response } from "express"
import { AppError } from "../lib/AppError.js"
import { CONTACT_MESSAGE_SENT } from "../constants/contact.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import type { ContactInput } from "../validators/contact.validator.js"

// The service is replaced with a fake, so these tests only cover what the controller does: validating the body,
// choosing the status code and passing errors on. The controller is loaded AFTER the fake is registered.
const mockSend = jest.fn<(input: ContactInput) => Promise<void>>()

let contactController: typeof import("../controllers/contact.controller.js").contactController

beforeAll(async () => {
  jest.doMock("../services/contact.service.js", () => ({
    contactService: { send: (input: ContactInput) => mockSend(input) },
  }))

  contactController = (await import("../controllers/contact.controller.js")).contactController
})

beforeEach(() => {
  mockSend.mockReset()
  mockSend.mockResolvedValue(undefined)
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

async function send(body: unknown) {
  const req = { body } as unknown as Request
  const res = fakeResponse()
  const next = jest.fn<(err?: unknown) => void>()

  await contactController.send(req, res as unknown as Response, next as unknown as NextFunction)

  return { res, next }
}

describe("contactController.send", () => {
  it("answers 200 and hands the trimmed fields to the service", async () => {
    const { res, next } = await send({ name: " Test ", email: "Test@Example.com", message: " Hi " })

    expect(mockSend).toHaveBeenCalledWith({ name: "Test", email: "test@example.com", message: "Hi" })
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ message: CONTACT_MESSAGE_SENT })
    expect(next).not.toHaveBeenCalled()
  })

  it("answers 400 with the fields that are wrong, and does not reach the service", async () => {
    const { res, next } = await send({ name: "", email: "nope", message: "Hi" })

    expect(res.status).toHaveBeenCalledWith(400)
    const body = res.json.mock.calls[0]![0] as { message: string; errors: object }
    expect(body.message).toBe(VALIDATION_ERROR_MESSAGE)
    expect(Object.keys(body.errors).sort()).toEqual(["email", "name"])
    expect(mockSend).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })

  it("passes the errors of the service on", async () => {
    const error = new AppError("Too many messages were sent. Try again later.", 429)
    mockSend.mockRejectedValue(error)

    const { res, next } = await send({ name: "Test", email: "test@example.com", message: "Hi" })

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
  })
})
