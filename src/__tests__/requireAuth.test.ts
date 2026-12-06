import { describe, it, expect, jest, beforeAll, afterAll, beforeEach } from "@jest/globals"
import jwt from "jsonwebtoken"
import type { NextFunction, Response } from "express"
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js"
import { AUTH_COOKIE_NAME, AUTH_ERROR_INVALID_SESSION, AUTH_ERROR_NOT_AUTHENTICATED } from "../constants/auth.js"

// The token is checked by the real jsonwebtoken; the account is a fake. What is checked is who is let in, what each refusal says,
// and that the id and the role of the request come from the account, and not from what the token says.
const SECRET = "require-auth-test-secret"

const mockFindActiveById = jest.fn<(id: number) => Promise<unknown>>()

let requireAuth: typeof import("../middleware/auth.middleware.js").requireAuth
let originalSecret: string | undefined

beforeAll(async () => {
  originalSecret = process.env.JWT_SECRET
  process.env.JWT_SECRET = SECRET

  jest.doMock("../repositories/user.repository.js", () => ({
    userRepository: { findActiveById: (id: number) => mockFindActiveById(id) },
  }))

  const loaded = await import("../middleware/auth.middleware.js")
  requireAuth = loaded.requireAuth
})

afterAll(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalSecret
})

beforeEach(() => {
  mockFindActiveById.mockReset()
  mockFindActiveById.mockResolvedValue({ user_id: 7, role: "USER" })
})

async function run(cookies: Record<string, string> | undefined) {
  const req = { cookies } as unknown as AuthenticatedRequest
  const next = jest.fn<(err?: unknown) => void>()
  await requireAuth(req, {} as Response, next as unknown as NextFunction)
  return { req, next }
}

const withToken = (token: string) => run({ [AUTH_COOKIE_NAME]: token })
const sign = (payload: object, secret = SECRET) => jwt.sign(payload, secret)
const refused = (message: string) => expect.objectContaining({ statusCode: 401, message })
const base64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url")

describe("requireAuth: no session", () => {
  it("answers 401 'Not authenticated' when there is no cookie, and asks nothing of the database", async () => {
    const { next } = await run({})

    expect(next).toHaveBeenCalledTimes(1)
    expect(next).toHaveBeenCalledWith(refused(AUTH_ERROR_NOT_AUTHENTICATED))
    expect(mockFindActiveById).not.toHaveBeenCalled()
  })

  it("answers the same when the request has no cookies at all", async () => {
    const { next } = await run(undefined)

    expect(next).toHaveBeenCalledWith(refused(AUTH_ERROR_NOT_AUTHENTICATED))
  })
})

describe("requireAuth: a token that is not good", () => {
  it("answers 401 'Invalid or expired session' for a token that is not a token", async () => {
    const { next } = await withToken("not-a-token")

    expect(next).toHaveBeenCalledWith(refused(AUTH_ERROR_INVALID_SESSION))
    expect(mockFindActiveById).not.toHaveBeenCalled()
  })

  it("answers the same for a token that another secret signed", async () => {
    const { next } = await withToken(sign({ sub: "7", role: "ADMIN" }, "another-secret"))

    expect(next).toHaveBeenCalledWith(refused(AUTH_ERROR_INVALID_SESSION))
    expect(mockFindActiveById).not.toHaveBeenCalled()
  })

  it("answers the same for a token that has expired", async () => {
    const { next } = await withToken(sign({ sub: "7", role: "USER", exp: Math.floor(Date.now() / 1000) - 10 }))

    expect(next).toHaveBeenCalledWith(refused(AUTH_ERROR_INVALID_SESSION))
    expect(mockFindActiveById).not.toHaveBeenCalled()
  })

  it("answers the same for a token that has no signature", async () => {
    const unsigned = `${base64({ alg: "none", typ: "JWT" })}.${base64({ sub: "7", role: "ADMIN" })}.`

    const { next } = await withToken(unsigned)

    expect(next).toHaveBeenCalledWith(refused(AUTH_ERROR_INVALID_SESSION))
    expect(mockFindActiveById).not.toHaveBeenCalled()
  })

  it.each([["abc"], ["1.5"], [undefined]])(
    "answers the same for a good token whose subject is not a whole number (%s)",
    async (sub) => {
      const payload = sub === undefined ? { role: "USER" } : { sub, role: "USER" }

      const { next } = await withToken(sign(payload))

      expect(next).toHaveBeenCalledWith(refused(AUTH_ERROR_INVALID_SESSION))
      expect(mockFindActiveById).not.toHaveBeenCalled()
    }
  )
})

describe("requireAuth: the account", () => {
  it("answers the same when there is no active account with that id (deleted or disabled since)", async () => {
    mockFindActiveById.mockResolvedValue(null)

    const { req, next } = await withToken(sign({ sub: "7", role: "USER" }))

    expect(mockFindActiveById).toHaveBeenCalledWith(7)
    expect(next).toHaveBeenCalledWith(refused(AUTH_ERROR_INVALID_SESSION))
    expect(req.userId).toBeUndefined()
  })

  it("lets a good token of an active account in, with its id and role, and passes on no error", async () => {
    const { req, next } = await withToken(sign({ sub: "7", role: "USER" }))

    expect(req.userId).toBe("7")
    expect(req.userRole).toBe("USER")
    expect(next).toHaveBeenCalledTimes(1)
    expect(next).toHaveBeenCalledWith()
  })

  it("takes the role from the account, and not from the token: a token that says ADMIN does not make an admin", async () => {
    const { req } = await withToken(sign({ sub: "7", role: "ADMIN" }))

    expect(req.userRole).toBe("USER")
  })

  it("passes on the error of the database, and does not let the request in", async () => {
    const failure = new Error("the database is down")
    mockFindActiveById.mockRejectedValue(failure)

    const { req, next } = await withToken(sign({ sub: "7", role: "USER" }))

    expect(next).toHaveBeenCalledWith(failure)
    expect(req.userId).toBeUndefined()
  })
})

describe("requireAuth: a server without the secret", () => {
  it("fails with an error and not with a 401: a missing secret is the fault of the server, not of the session", async () => {
    delete process.env.JWT_SECRET

    try {
      await expect(withToken(sign({ sub: "7", role: "USER" }))).rejects.toThrow(
        "Missing required environment variable: JWT_SECRET"
      )
    } finally {
      process.env.JWT_SECRET = SECRET
    }

    expect(mockFindActiveById).not.toHaveBeenCalled()
  })

  it("still answers 401 'Not authenticated' to a request without a cookie, whatever the secret", async () => {
    delete process.env.JWT_SECRET

    try {
      const { next } = await run({})

      expect(next).toHaveBeenCalledWith(refused(AUTH_ERROR_NOT_AUTHENTICATED))
    } finally {
      process.env.JWT_SECRET = SECRET
    }
  })
})
