import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals"
import type { NextFunction, Request, Response } from "express"
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js"
import { AUTH_COOKIE_MAX_AGE_MS, AUTH_COOKIE_NAME } from "../constants/auth.js"

// The service is a fake; the validators are the real ones. What is checked is what the controller hands to the service, which
// cookie it sets (the controller is loaded anew for each test: the cookie options are read when it is loaded), and what it
// answers. The request and the response are fakes that remember what they were asked.
const mockRegister = jest.fn<(input: unknown, meta: unknown) => Promise<unknown>>()
const mockLogin = jest.fn<(input: unknown, meta: unknown) => Promise<unknown>>()
const mockGetCurrentUser = jest.fn<(id: string) => Promise<unknown>>()

const USER = { user_id: 7, name: "Sam User", email: "sam@example.com", role: "USER" }
const META = { ip_address: "203.0.113.5", user_agent: "jest" }
const FAILURE = new Error("the service failed")

let originalEnv: string | undefined

async function load() {
  jest.resetModules()
  jest.doMock("../services/auth.service.js", () => ({
    authService: {
      register: (input: unknown, meta: unknown) => mockRegister(input, meta),
      login: (input: unknown, meta: unknown) => mockLogin(input, meta),
      getCurrentUser: (id: string) => mockGetCurrentUser(id),
    },
  }))
  const loaded = await import("../controllers/auth.controller.js")
  return loaded.authController
}

beforeEach(() => {
  originalEnv = process.env.NODE_ENV
  process.env.NODE_ENV = "test"
  mockRegister.mockReset()
  mockLogin.mockReset()
  mockGetCurrentUser.mockReset()
  mockRegister.mockResolvedValue({ token: "the-token", user: USER })
  mockLogin.mockResolvedValue({ token: "the-token", user: USER })
  mockGetCurrentUser.mockResolvedValue(USER)
})

afterEach(() => {
  if (originalEnv === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = originalEnv
})

function fakeRes() {
  const res = {
    status: jest.fn<(code: number) => unknown>(),
    json: jest.fn<(body: unknown) => unknown>(),
    cookie: jest.fn<(name: string, value: string, options: unknown) => unknown>(),
    clearCookie: jest.fn<(name: string, options: unknown) => unknown>(),
  }
  res.status.mockReturnValue(res)
  res.json.mockReturnValue(res)
  return res
}

const asRes = (res: ReturnType<typeof fakeRes>) => res as unknown as Response
const reqWith = (body: unknown) =>
  ({ body, ip: META.ip_address, headers: { "user-agent": META.user_agent } }) as unknown as Request
const fakeNext = () => jest.fn<(err?: unknown) => void>()
const asNext = (next: ReturnType<typeof fakeNext>) => next as unknown as NextFunction

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: false,
  sameSite: "lax",
  maxAge: AUTH_COOKIE_MAX_AGE_MS,
  path: "/",
}
const CLEAR_OPTIONS = { httpOnly: true, secure: false, sameSite: "lax", path: "/" }

const REGISTER_BODY = { name: "Sam User", email: " Sam@Example.COM ", password: "password123" }
const LOGIN_BODY = { email: " Sam@Example.COM ", password: "password123" }

describe("authController.register", () => {
  it("answers 400 with the problems of each field, and does not call the service", async () => {
    const controller = await load()
    const res = fakeRes()

    await controller.register(reqWith({}), asRes(res), asNext(fakeNext()))

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      message: "Validation failed",
      errors: { name: expect.any(Array), email: expect.any(Array), password: expect.any(Array) },
    })
    expect(mockRegister).not.toHaveBeenCalled()
    expect(res.cookie).not.toHaveBeenCalled()
  })

  it("gives the service the input as the schema has cleaned it (the e-mail trimmed and in lower case), and where the request came from", async () => {
    const controller = await load()

    await controller.register(reqWith(REGISTER_BODY), asRes(fakeRes()), asNext(fakeNext()))

    expect(mockRegister).toHaveBeenCalledWith({ name: "Sam User", email: "sam@example.com", password: "password123" }, META)
  })

  it("sets the token in an HttpOnly cookie, and answers 201 with the user", async () => {
    const controller = await load()
    const res = fakeRes()

    await controller.register(reqWith(REGISTER_BODY), asRes(res), asNext(fakeNext()))

    expect(res.cookie).toHaveBeenCalledWith(AUTH_COOKIE_NAME, "the-token", COOKIE_OPTIONS)
    expect(res.status).toHaveBeenCalledWith(201)
    expect(res.json).toHaveBeenCalledWith({ user: USER })
  })

  it("makes the cookie secure in production, and only there", async () => {
    process.env.NODE_ENV = "production"
    const controller = await load()
    const res = fakeRes()

    await controller.register(reqWith(REGISTER_BODY), asRes(res), asNext(fakeNext()))

    expect(res.cookie).toHaveBeenCalledWith(AUTH_COOKIE_NAME, "the-token", { ...COOKIE_OPTIONS, secure: true })
  })

  it("passes the error of the service on, and sets no cookie", async () => {
    mockRegister.mockRejectedValue(FAILURE)
    const controller = await load()
    const res = fakeRes()
    const next = fakeNext()

    await controller.register(reqWith(REGISTER_BODY), asRes(res), asNext(next))

    expect(next).toHaveBeenCalledWith(FAILURE)
    expect(res.cookie).not.toHaveBeenCalled()
    expect(res.status).not.toHaveBeenCalled()
  })
})

describe("authController.login", () => {
  it("answers 400 with the problems of each field, and does not call the service", async () => {
    const controller = await load()
    const res = fakeRes()

    await controller.login(reqWith({ email: "nope", password: "" }), asRes(res), asNext(fakeNext()))

    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith({
      message: "Validation failed",
      errors: { email: expect.any(Array), password: expect.any(Array) },
    })
    expect(mockLogin).not.toHaveBeenCalled()
    expect(res.cookie).not.toHaveBeenCalled()
  })

  it("gives the service the input as the schema has cleaned it, and where the request came from", async () => {
    const controller = await load()

    await controller.login(reqWith(LOGIN_BODY), asRes(fakeRes()), asNext(fakeNext()))

    expect(mockLogin).toHaveBeenCalledWith({ email: "sam@example.com", password: "password123" }, META)
  })

  it("sets the token in an HttpOnly cookie, and answers 200 with the user", async () => {
    const controller = await load()
    const res = fakeRes()

    await controller.login(reqWith(LOGIN_BODY), asRes(res), asNext(fakeNext()))

    expect(res.cookie).toHaveBeenCalledWith(AUTH_COOKIE_NAME, "the-token", COOKIE_OPTIONS)
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ user: USER })
  })

  it("passes the error of the service on (a refusal), and sets no cookie", async () => {
    mockLogin.mockRejectedValue(FAILURE)
    const controller = await load()
    const res = fakeRes()
    const next = fakeNext()

    await controller.login(reqWith(LOGIN_BODY), asRes(res), asNext(next))

    expect(next).toHaveBeenCalledWith(FAILURE)
    expect(res.cookie).not.toHaveBeenCalled()
    expect(res.status).not.toHaveBeenCalled()
  })
})

describe("authController.logout", () => {
  it("clears the cookie with the attributes it was set with, and answers 200", async () => {
    const controller = await load()
    const res = fakeRes()

    controller.logout({} as Request, asRes(res))

    expect(res.clearCookie).toHaveBeenCalledWith(AUTH_COOKIE_NAME, CLEAR_OPTIONS)
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ message: "Logged out" })
  })

  it("clears the cookie as a secure one in production, as it was set", async () => {
    process.env.NODE_ENV = "production"
    const controller = await load()
    const res = fakeRes()

    controller.logout({} as Request, asRes(res))

    expect(res.clearCookie).toHaveBeenCalledWith(AUTH_COOKIE_NAME, { ...CLEAR_OPTIONS, secure: true })
  })
})

describe("authController.getCurrentUser", () => {
  it("asks the service for the id that the session gave, and answers 200 with the user", async () => {
    const controller = await load()
    const res = fakeRes()

    await controller.getCurrentUser({ userId: "7" } as unknown as AuthenticatedRequest, asRes(res), asNext(fakeNext()))

    expect(mockGetCurrentUser).toHaveBeenCalledWith("7")
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ user: USER })
  })

  it("passes the error of the service on (the user is gone)", async () => {
    mockGetCurrentUser.mockRejectedValue(FAILURE)
    const controller = await load()
    const res = fakeRes()
    const next = fakeNext()

    await controller.getCurrentUser({ userId: "7" } as unknown as AuthenticatedRequest, asRes(res), asNext(next))

    expect(next).toHaveBeenCalledWith(FAILURE)
    expect(res.status).not.toHaveBeenCalled()
  })
})
