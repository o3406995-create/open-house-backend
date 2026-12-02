import { describe, it, expect, jest, beforeAll, afterAll, beforeEach } from "@jest/globals"
import bcrypt from "bcrypt"
import jwt from "jsonwebtoken"
import { AUTH_ERROR_ACCOUNT_DISABLED, AUTH_ERROR_INVALID_CREDENTIALS } from "../constants/auth.js"
import { ACCOUNT_STATUS_ACTIVE, ACCOUNT_STATUS_DISABLED } from "../constants/account.js"

// The lookups of the account and the log are fakes. The hash, the token and the errors are the real ones: what is checked is
// who gets in, and what each refusal says. The service is loaded AFTER the fakes are registered (see
// savedProperty.service.test.ts for why).
const SECRET = "auth-service-login-test-secret"
const PASSWORD = "password123"
const META = { ip_address: "203.0.113.5", user_agent: "jest" }

const mockFindByEmail = jest.fn<(email: string) => Promise<unknown>>()
const mockLog = jest.fn<(entry: unknown) => Promise<unknown>>()

let authService: typeof import("../services/auth.service.js").authService
let hash = ""
let originalSecret: string | undefined

beforeAll(async () => {
  originalSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = SECRET
  hash = await bcrypt.hash(PASSWORD, 4)

  jest.doMock("../repositories/user.repository.js", () => ({
    userRepository: { findByEmail: (email: string) => mockFindByEmail(email) },
  }))
  jest.doMock("../repositories/activityLog.repository.js", () => ({
    activityLogRepository: { create: (entry: unknown) => mockLog(entry) },
  }))

  const loaded = await import("../services/auth.service.js")
  authService = loaded.authService
})

afterAll(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalSecret
})

const account = (extra: Record<string, unknown> = {}) => ({
  user_id: 7,
  name: "Alex Agent",
  email: "alex@example.com",
  password_hash: hash,
  phone: null,
  role: "AGENT",
  status: ACCOUNT_STATUS_ACTIVE,
  is_deleted: false,
  ...extra,
})

const login = (password = PASSWORD) => authService.login({ email: "alex@example.com", password }, META)

beforeEach(() => {
  mockFindByEmail.mockReset()
  mockLog.mockReset()
  mockFindByEmail.mockResolvedValue(account())
  mockLog.mockResolvedValue({})
})

describe("authService.login: who gets in", () => {
  it("logs in an active account with the right password, and answers a token and the user", async () => {
    const result = await login()

    expect(typeof result.token).toBe("string")
    expect(result.user).toMatchObject({ user_id: 7, email: "alex@example.com", role: "AGENT" })
  })

  it("asks for the account by the e-mail that was given", async () => {
    await login()

    expect(mockFindByEmail).toHaveBeenCalledWith("alex@example.com")
  })

  it("writes the id and the role of the account in the token", async () => {
    const { token } = await login()
    const payload = jwt.verify(token, SECRET) as { sub: string; role: string }

    expect(payload.sub).toBe("7")
    expect(payload.role).toBe("AGENT")
  })

  it("never lets the password hash out", async () => {
    const { user } = await login()

    expect(Object.keys(user)).not.toContain("password_hash")
    expect(JSON.stringify(user)).not.toContain(hash)
  })

  it("answers 401 for an e-mail that is not registered, and logs the failed attempt", async () => {
    mockFindByEmail.mockResolvedValue(null)

    await expect(login()).rejects.toMatchObject({ statusCode: 401, message: AUTH_ERROR_INVALID_CREDENTIALS })
    expect(mockLog).toHaveBeenCalledWith(expect.objectContaining({ action: "LOGIN", success: false }))
  })

  it("answers the same 401 for a wrong password", async () => {
    await expect(login("not-the-password")).rejects.toMatchObject({
      statusCode: 401,
      message: AUTH_ERROR_INVALID_CREDENTIALS,
    })
  })
})

describe("authService.login: deleted and disabled accounts", () => {
  it("answers the same 401 for a deleted account that has the right password: it never says that the account was deleted", async () => {
    mockFindByEmail.mockResolvedValue(account({ is_deleted: true }))

    await expect(login()).rejects.toMatchObject({ statusCode: 401, message: AUTH_ERROR_INVALID_CREDENTIALS })
  })

  it("answers 403, and says that the account is disabled, for a disabled account that has the right password", async () => {
    mockFindByEmail.mockResolvedValue(account({ status: ACCOUNT_STATUS_DISABLED }))

    await expect(login()).rejects.toMatchObject({ statusCode: 403, message: AUTH_ERROR_ACCOUNT_DISABLED })
  })

  it("does not say that an account is disabled to somebody who does not know the password", async () => {
    mockFindByEmail.mockResolvedValue(account({ status: ACCOUNT_STATUS_DISABLED }))

    await expect(login("not-the-password")).rejects.toMatchObject({
      statusCode: 401,
      message: AUTH_ERROR_INVALID_CREDENTIALS,
    })
  })

  it("looks at deleted before disabled: an account that is both gets the plain 401", async () => {
    mockFindByEmail.mockResolvedValue(account({ is_deleted: true, status: ACCOUNT_STATUS_DISABLED }))

    await expect(login()).rejects.toMatchObject({ statusCode: 401, message: AUTH_ERROR_INVALID_CREDENTIALS })
  })

  it("hands out no token for a disabled account", async () => {
    mockFindByEmail.mockResolvedValue(account({ status: ACCOUNT_STATUS_DISABLED }))

    const result = await login().catch((err: unknown) => err)

    expect((result as { token?: string }).token).toBeUndefined()
  })
})

describe("authService.login: the log", () => {
  it("logs a successful login with the id of the account", async () => {
    await login()

    expect(mockLog).toHaveBeenCalledWith(expect.objectContaining({ user_id: 7, action: "LOGIN", success: true }))
  })

  it("still logs in when the log cannot be written", async () => {
    const quiet = jest.spyOn(console, "error").mockImplementation(() => undefined)
    mockLog.mockRejectedValue(new Error("log is down"))

    await expect(login()).resolves.toMatchObject({ user: { user_id: 7 } })

    quiet.mockRestore()
  })
})
