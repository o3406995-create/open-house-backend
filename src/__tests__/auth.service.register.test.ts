import { describe, it, expect, jest, beforeAll, afterAll, beforeEach } from "@jest/globals"
import bcrypt from "bcrypt"
import jwt from "jsonwebtoken"
import { ACCOUNT_STATUS_ACTIVE } from "../constants/account.js"

// As in auth.service.login.test.ts: the lookups of the account and the log are fakes, the hash, the token and the errors are the real
// ones, and the service is loaded AFTER the fakes are registered. What is checked here: what is stored for a new account, who is
// turned away, and what is logged.
const SECRET = "auth-service-register-test-secret"
const PASSWORD = "password123"
const META = { ip_address: "203.0.113.5", user_agent: "jest" }
const INPUT = { name: "Sam User", email: "sam@example.com", password: PASSWORD }

const mockFindByEmail = jest.fn<(email: string) => Promise<unknown>>()
const mockFindActiveById = jest.fn<(id: number) => Promise<unknown>>()
const mockCreate = jest.fn<(data: unknown) => Promise<unknown>>()
const mockLog = jest.fn<(entry: unknown) => Promise<unknown>>()

let authService: typeof import("../services/auth.service.js").authService
let originalSecret: string | undefined

beforeAll(async () => {
  originalSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = SECRET

  jest.doMock("../repositories/user.repository.js", () => ({
    userRepository: {
      findByEmail: (email: string) => mockFindByEmail(email),
      findActiveById: (id: number) => mockFindActiveById(id),
      create: (data: unknown) => mockCreate(data),
    },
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

// The row as the database gives it back
const stored = (extra: Record<string, unknown> = {}) => ({
  user_id: 7,
  name: INPUT.name,
  email: INPUT.email,
  password_hash: "the-stored-hash",
  phone: null,
  role: "USER",
  status: ACCOUNT_STATUS_ACTIVE,
  is_deleted: false,
  ...extra,
})

const register = (input: typeof INPUT = INPUT) => authService.register(input, META)

beforeEach(() => {
  mockFindByEmail.mockReset()
  mockFindActiveById.mockReset()
  mockCreate.mockReset()
  mockLog.mockReset()
  mockFindByEmail.mockResolvedValue(null)
  mockFindActiveById.mockResolvedValue(stored())
  mockCreate.mockResolvedValue(stored())
  mockLog.mockResolvedValue({})
})

const createdWith = () =>
  mockCreate.mock.calls[0]?.[0] as { name: string; email: string; password_hash: string }

describe("authService.register: what is stored", () => {
  it("asks for the account by the e-mail that was given, before anything is written", async () => {
    await register()

    expect(mockFindByEmail).toHaveBeenCalledWith(INPUT.email)
  })

  it("stores the name, the e-mail and a hash of the password, and nothing else", async () => {
    await register()

    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(Object.keys(createdWith()).sort()).toEqual(["email", "name", "password_hash"])
    expect(createdWith().name).toBe(INPUT.name)
    expect(createdWith().email).toBe(INPUT.email)
  })

  it("never stores the password itself: the hash is one the password matches", async () => {
    await register()

    expect(createdWith().password_hash).not.toBe(PASSWORD)
    expect(await bcrypt.compare(PASSWORD, createdWith().password_hash)).toBe(true)
  })

  it("ignores a role in the input: the public sign-up cannot make an agent or an admin", async () => {
    await register({ ...INPUT, role: "ADMIN" } as typeof INPUT)

    expect(Object.keys(createdWith()).sort()).toEqual(["email", "name", "password_hash"])
  })
})

describe("authService.register: what is answered", () => {
  it("answers a token for the new account, with its id and its role", async () => {
    const { token } = await register()

    const payload = jwt.verify(token, SECRET) as { sub: string; role: string }
    expect(payload.sub).toBe("7")
    expect(payload.role).toBe("USER")
  })

  it("answers the user, and never lets the password hash out", async () => {
    const { user } = await register()

    expect(user).toMatchObject({ user_id: 7, email: INPUT.email, role: "USER" })
    expect(user).not.toHaveProperty("password_hash")
  })
})

describe("authService.register: an e-mail that is taken", () => {
  it("answers 409 and writes nothing", async () => {
    mockFindByEmail.mockResolvedValue(stored())

    await expect(register()).rejects.toMatchObject({ statusCode: 409, message: "Email is already registered." })
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it("answers 409 for the e-mail of a deleted account too: it cannot be registered again", async () => {
    mockFindByEmail.mockResolvedValue(stored({ is_deleted: true }))

    await expect(register()).rejects.toMatchObject({ statusCode: 409 })
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it("logs the failed attempt, without the id of a user", async () => {
    mockFindByEmail.mockResolvedValue(stored())

    await expect(register()).rejects.toBeDefined()

    expect(mockLog).toHaveBeenCalledWith(expect.objectContaining({ action: "REGISTER", success: false }))
    expect((mockLog.mock.calls[0]?.[0] as { user_id?: number }).user_id).toBeUndefined()
  })
})

describe("authService.register: the log", () => {
  it("logs a successful sign-up with the id of the account and where it came from", async () => {
    await register()

    expect(mockLog).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 7,
        action: "REGISTER",
        success: true,
        ip_address: META.ip_address,
        user_agent: META.user_agent,
      })
    )
  })

  it("never writes the password to the log", async () => {
    await register()
    mockFindByEmail.mockResolvedValue(stored())
    await expect(register()).rejects.toBeDefined()

    expect(JSON.stringify(mockLog.mock.calls)).not.toContain(PASSWORD)
  })

  it("still registers when the log cannot be written", async () => {
    const quiet = jest.spyOn(console, "error").mockImplementation(() => {})
    mockLog.mockRejectedValue(new Error("the log is down"))

    try {
      const { token, user } = await register()

      expect(token).toBeTruthy()
      expect(user).toMatchObject({ user_id: 7 })
    } finally {
      quiet.mockRestore()
    }
  })
})

describe("authService.getCurrentUser", () => {
  it("asks for the active account by the id as a number, and answers it without the password hash", async () => {
    const user = await authService.getCurrentUser("7")

    expect(mockFindActiveById).toHaveBeenCalledWith(7)
    expect(user).toMatchObject({ user_id: 7, email: INPUT.email })
    expect(user).not.toHaveProperty("password_hash")
  })

  it("answers 404 when there is no active account with that id (deleted or disabled)", async () => {
    mockFindActiveById.mockResolvedValue(null)

    await expect(authService.getCurrentUser("7")).rejects.toMatchObject({ statusCode: 404, message: "User not found." })
  })
})
