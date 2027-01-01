import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals"
import type { EmailMessage } from "../types/email.js"
import {
  CONTACT_ERROR_NOT_AVAILABLE,
  CONTACT_ERROR_NOT_SENT,
  CONTACT_ERROR_TOO_MANY,
  CONTACT_LIMIT_MAX,
} from "../constants/contact.js"

// The email service is replaced with a fake, so no email is sent. The contact service keeps a count of what it sent
// in the module, so each test loads it again (resetModules) to start from nothing.
const mockSend = jest.fn<(message: EmailMessage) => Promise<void>>()
const OWNER = "owner@example.com"
const INPUT = { name: "Test User", email: "visitor@example.com", message: "Hello there" }

let contactService: typeof import("../services/contact.service.js").contactService
let AppError: typeof import("../lib/AppError.js").AppError
const savedTo = process.env.CONTACT_EMAIL_TO

async function load() {
  jest.resetModules()
  jest.doMock("../services/email.service.js", () => ({
    emailService: { send: (message: EmailMessage) => mockSend(message) },
  }))
  contactService = (await import("../services/contact.service.js")).contactService
  // Loaded with the service: after resetModules the service has its own copy of the class, and instanceof needs that copy
  AppError = (await import("../lib/AppError.js")).AppError
}

beforeEach(async () => {
  process.env.CONTACT_EMAIL_TO = OWNER
  await load()
  mockSend.mockResolvedValue(undefined)
})

afterEach(() => {
  if (savedTo === undefined) delete process.env.CONTACT_EMAIL_TO
  else process.env.CONTACT_EMAIL_TO = savedTo
})

describe("contactService.send", () => {
  it("sends one email to the owner, with the visitor as the reply-to address", async () => {
    await contactService.send(INPUT)

    expect(mockSend).toHaveBeenCalledTimes(1)
    const message = mockSend.mock.calls[0]![0]
    expect(message.to).toBe(OWNER)
    expect(message.replyTo).toBe("visitor@example.com")
    expect(message.subject).toBe("Open House contact form: Test User")
    expect(message.html).toContain("Test User")
    expect(message.html).toContain("visitor@example.com")
    expect(message.html).toContain("Hello there")
  })

  it("escapes what the visitor wrote, so that it is text and not markup", async () => {
    await contactService.send({ name: "<b>Bob</b>", email: "visitor@example.com", message: '<img src=x onerror="hack()">' })

    const html = mockSend.mock.calls[0]![0].html
    expect(html).not.toContain("<b>")
    expect(html).not.toContain("<img")
    expect(html).toContain("&lt;b&gt;Bob&lt;/b&gt;")
    expect(html).toContain("&lt;img src=x onerror=&quot;hack()&quot;&gt;")
  })

  it.each([undefined, "", "   ", "null", "not an address"])("answers 503, and sends nothing, when CONTACT_EMAIL_TO is %j", async (value) => {
    if (value === undefined) delete process.env.CONTACT_EMAIL_TO
    else process.env.CONTACT_EMAIL_TO = value

    await expect(contactService.send(INPUT)).rejects.toMatchObject({ message: CONTACT_ERROR_NOT_AVAILABLE, statusCode: 503 })
    expect(mockSend).not.toHaveBeenCalled()
  })

  it("answers 429 after the most that may be sent, and sends no more", async () => {
    for (let sent = 0; sent < CONTACT_LIMIT_MAX; sent += 1) await contactService.send(INPUT)

    await expect(contactService.send(INPUT)).rejects.toMatchObject({ message: CONTACT_ERROR_TOO_MANY, statusCode: 429 })
    expect(mockSend).toHaveBeenCalledTimes(CONTACT_LIMIT_MAX)
  })

  it("does not use up the allowance when nobody is there to receive the message", async () => {
    delete process.env.CONTACT_EMAIL_TO
    for (let tries = 0; tries < CONTACT_LIMIT_MAX + 1; tries += 1) await contactService.send(INPUT).catch(() => undefined)

    process.env.CONTACT_EMAIL_TO = OWNER
    await expect(contactService.send(INPUT)).resolves.toBeUndefined()
  })

  it("tells the visitor only that the message could not be sent when the email service fails", async () => {
    mockSend.mockRejectedValue(new AppError("The email service did not accept the email.", 502))

    const error = await contactService.send(INPUT).catch((err: unknown) => err)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ message: CONTACT_ERROR_NOT_SENT, statusCode: 502 })
  })

  it("passes on an error that is not one of the email service", async () => {
    mockSend.mockRejectedValue(new TypeError("a bug"))

    await expect(contactService.send(INPUT)).rejects.toThrow("a bug")
  })
})
