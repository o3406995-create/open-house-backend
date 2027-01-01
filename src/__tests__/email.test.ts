import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals"
import { emailService } from "../services/email.service.js"
import { resendEmailProvider } from "../providers/resendEmailProvider.js"
import { logEmailProvider } from "../providers/logEmailProvider.js"
import { AppError } from "../lib/AppError.js"
import {
  EMAIL_ERROR_INVALID_ADDRESS,
  EMAIL_ERROR_INVALID_SUBJECT,
  EMAIL_ERROR_NO_KEY,
  EMAIL_ERROR_REJECTED,
  EMAIL_ERROR_TIMEOUT,
  EMAIL_ERROR_UNREACHABLE,
  RESEND_API_URL,
} from "../constants/email.js"

// No test sends an email: fetch is replaced by a fake, and the log is muted.
const KEY = "re_test_key_that_must_never_be_logged"
const ADDRESS = "someone@example.com"
const EMAIL = { from: "from@example.com", to: ADDRESS, subject: "Hello", html: "<p>Hi</p>" }

const ENV_NAMES = ["EMAIL_PROVIDER", "EMAIL_FROM", "RESEND_API_KEY"]
let savedEnv: Record<string, string | undefined>
let fetchSpy: jest.SpiedFunction<typeof fetch>
let logSpy: jest.SpiedFunction<typeof console.log>
let errorSpy: jest.SpiedFunction<typeof console.error>

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
}

function everythingLogged(): string {
  return JSON.stringify([...logSpy.mock.calls, ...errorSpy.mock.calls])
}

beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_NAMES.map((name) => [name, process.env[name]]))
  for (const name of ENV_NAMES) delete process.env[name]
  fetchSpy = jest.spyOn(globalThis, "fetch").mockResolvedValue(answer(200, { id: "abc" }))
  logSpy = jest.spyOn(console, "log").mockImplementation(() => undefined)
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined)
})

afterEach(() => {
  for (const name of ENV_NAMES) {
    if (savedEnv[name] === undefined) delete process.env[name]
    else process.env[name] = savedEnv[name]
  }
  jest.restoreAllMocks()
})

describe("resendEmailProvider", () => {
  it("posts the email to Resend with the key", async () => {
    process.env.RESEND_API_KEY = KEY

    await resendEmailProvider.send(EMAIL)

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(RESEND_API_URL)
    expect(init.method).toBe("POST")
    expect(init.headers).toEqual({ Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" })
    expect(JSON.parse(String(init.body))).toEqual({ from: EMAIL.from, to: [ADDRESS], subject: "Hello", html: "<p>Hi</p>" })
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it("fails with 500, and sends nothing, when there is no key", async () => {
    await expect(resendEmailProvider.send(EMAIL)).rejects.toMatchObject({ message: EMAIL_ERROR_NO_KEY, statusCode: 500 })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("fails with 502 when Resend does not take the email, and logs only the status and the name of the error", async () => {
    process.env.RESEND_API_KEY = KEY
    fetchSpy.mockResolvedValue(answer(403, { name: "validation_error", message: `You can only send to ${ADDRESS}` }))

    await expect(resendEmailProvider.send(EMAIL)).rejects.toMatchObject({ message: EMAIL_ERROR_REJECTED, statusCode: 502 })

    expect(errorSpy).toHaveBeenCalledWith("Email service answered 403 (validation_error)")
    expect(everythingLogged()).not.toContain(ADDRESS)
    expect(everythingLogged()).not.toContain(KEY)
  })

  it("copes with an answer that is not JSON", async () => {
    process.env.RESEND_API_KEY = KEY
    fetchSpy.mockResolvedValue(new Response("Bad gateway", { status: 502 }))

    await expect(resendEmailProvider.send(EMAIL)).rejects.toMatchObject({ statusCode: 502 })
    expect(errorSpy).toHaveBeenCalledWith("Email service answered 502 (unknown)")
  })

  it("fails with 504 when the request takes too long", async () => {
    process.env.RESEND_API_KEY = KEY
    fetchSpy.mockRejectedValue(Object.assign(new Error("timed out"), { name: "TimeoutError" }))

    await expect(resendEmailProvider.send(EMAIL)).rejects.toMatchObject({ message: EMAIL_ERROR_TIMEOUT, statusCode: 504 })
  })

  it("fails with 502 when Resend cannot be reached", async () => {
    process.env.RESEND_API_KEY = KEY
    fetchSpy.mockRejectedValue(new TypeError("fetch failed"))

    const error = await resendEmailProvider.send(EMAIL).catch((err: unknown) => err)

    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ message: EMAIL_ERROR_UNREACHABLE, statusCode: 502 })
  })
})

describe("logEmailProvider", () => {
  it("sends nothing and logs neither the address nor the text", async () => {
    await logEmailProvider.send(EMAIL)

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(logSpy).toHaveBeenCalledTimes(1)
    expect(everythingLogged()).not.toContain(ADDRESS)
    expect(everythingLogged()).not.toContain("Hi")
  })
})

describe("emailService.send", () => {
  it("sends nothing while EMAIL_PROVIDER is not resend", async () => {
    await emailService.send({ to: ADDRESS, subject: "Hello", html: "<p>Hi</p>" })

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(logSpy).toHaveBeenCalledTimes(1)
  })

  it("sends through Resend when EMAIL_PROVIDER is resend, from the test address by default", async () => {
    process.env.EMAIL_PROVIDER = "resend"
    process.env.RESEND_API_KEY = KEY

    await emailService.send({ to: `  ${ADDRESS} `, subject: " Hello ", html: "<p>Hi</p>" })

    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({
      from: "onboarding@resend.dev",
      to: [ADDRESS],
      subject: "Hello",
      html: "<p>Hi</p>",
    })
  })

  it("uses EMAIL_FROM as the sender when it is set", async () => {
    process.env.EMAIL_PROVIDER = "resend"
    process.env.RESEND_API_KEY = KEY
    process.env.EMAIL_FROM = "Open House <hello@example.com>"

    await emailService.send({ to: ADDRESS, subject: "Hello", html: "<p>Hi</p>" })

    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(String(init.body)).from).toBe("Open House <hello@example.com>")
  })

  it("sends reply_to when there is a reply-to address, and nothing of it when there is none", async () => {
    process.env.EMAIL_PROVIDER = "resend"
    process.env.RESEND_API_KEY = KEY

    await emailService.send({ to: ADDRESS, subject: "Hello", html: "<p>Hi</p>", replyTo: " Visitor@Example.com " })
    await emailService.send({ to: ADDRESS, subject: "Hello", html: "<p>Hi</p>" })

    const first = JSON.parse(String((fetchSpy.mock.calls[0] as [string, RequestInit])[1].body))
    const second = JSON.parse(String((fetchSpy.mock.calls[1] as [string, RequestInit])[1].body))
    expect(first.reply_to).toBe("Visitor@Example.com")
    expect(second).not.toHaveProperty("reply_to")
  })

  it.each(["", "not an address", "x@example.com\nBcc: y@example.com"])(
    "rejects the reply-to address %j with 400, and sends nothing",
    async (replyTo) => {
      process.env.EMAIL_PROVIDER = "resend"
      process.env.RESEND_API_KEY = KEY

      await expect(emailService.send({ to: ADDRESS, subject: "Hello", html: "<p>Hi</p>", replyTo })).rejects.toMatchObject({
        message: EMAIL_ERROR_INVALID_ADDRESS,
        statusCode: 400,
      })
      expect(fetchSpy).not.toHaveBeenCalled()
    },
  )

  it("takes EMAIL_PROVIDER with other capitals and spaces as resend", async () => {
    process.env.EMAIL_PROVIDER = " Resend "
    process.env.RESEND_API_KEY = KEY

    await emailService.send({ to: ADDRESS, subject: "Hello", html: "<p>Hi</p>" })

    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it.each(["", "not an address", "a@b", "two@example.com, three@example.com", "x@example.com\nBcc: y@example.com"])(
    "rejects the address %j with 400, and sends nothing",
    async (to) => {
      process.env.EMAIL_PROVIDER = "resend"
      process.env.RESEND_API_KEY = KEY

      await expect(emailService.send({ to, subject: "Hello", html: "<p>Hi</p>" })).rejects.toMatchObject({
        message: EMAIL_ERROR_INVALID_ADDRESS,
        statusCode: 400,
      })
      expect(fetchSpy).not.toHaveBeenCalled()
    },
  )

  it.each(["", "   ", "Line one\nLine two", "Line one\r\nBcc: y@example.com"])(
    "rejects the subject %j with 400, and sends nothing",
    async (subject) => {
      process.env.EMAIL_PROVIDER = "resend"
      process.env.RESEND_API_KEY = KEY

      await expect(emailService.send({ to: ADDRESS, subject, html: "<p>Hi</p>" })).rejects.toMatchObject({
        message: EMAIL_ERROR_INVALID_SUBJECT,
        statusCode: 400,
      })
      expect(fetchSpy).not.toHaveBeenCalled()
    },
  )

  it("passes on the failure of the provider", async () => {
    process.env.EMAIL_PROVIDER = "resend"
    process.env.RESEND_API_KEY = KEY
    fetchSpy.mockResolvedValue(answer(500, { name: "application_error" }))

    await expect(emailService.send({ to: ADDRESS, subject: "Hello", html: "<p>Hi</p>" })).rejects.toMatchObject({
      statusCode: 502,
    })
  })
})
