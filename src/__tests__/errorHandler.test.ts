import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals"
import express, { type Express, type NextFunction, type Request, type Response } from "express"
import request from "supertest"
import { errorHandler, notFoundHandler } from "../middleware/errorHandler.js"
import { AppError } from "../lib/AppError.js"
import {
  ERROR_BAD_REQUEST,
  ERROR_BODY_TOO_LARGE,
  ERROR_CONFLICT,
  ERROR_DUPLICATE,
  ERROR_INTERNAL,
  ERROR_INVALID_JSON,
  ERROR_RECORD_NOT_FOUND,
  ERROR_ROUTE_NOT_FOUND,
  JSON_BODY_LIMIT,
  PRISMA_RECORD_NOT_FOUND_CODE,
} from "../constants/errors.js"
import { PRISMA_TRANSACTION_CONFLICT_CODE, PRISMA_UNIQUE_CONSTRAINT_CODE } from "../constants/savedProperty.js"

// A little application with the real parser of the body, the real handler of the errors and the real handler of the paths that
// do not exist. Its routes only throw what the test put in `thrown`, in the three ways that a route can fail.
let thrown: unknown

const app: Express = express()
app.use(express.json({ limit: JSON_BODY_LIMIT }))
app.post("/echo", (req, res) => res.status(200).json({ body: req.body }))
app.get("/next", (_req, _res, next) => next(thrown))
app.get("/sync", () => {
  throw thrown
})
app.get("/async", async () => {
  throw thrown
})
app.use(notFoundHandler)
app.use(errorHandler)

const originalError = console.error
const logged = jest.fn<(...args: unknown[]) => void>()

beforeEach(() => {
  thrown = undefined
  logged.mockReset()
  console.error = logged
})

afterEach(() => {
  console.error = originalError
})

const databaseError = (code: string) => Object.assign(new Error("the database says no"), { code })

describe("errorHandler: what the code throws on purpose", () => {
  it("answers with the status and the message of an AppError, as JSON, and logs nothing", async () => {
    thrown = new AppError("Nope.", 403)

    const res = await request(app).get("/next")

    expect(res.status).toBe(403)
    expect(res.headers["content-type"]).toContain("application/json")
    expect(res.body).toEqual({ message: "Nope." })
    expect(logged).not.toHaveBeenCalled()
  })

  it("keeps the message of an error of the data source", async () => {
    thrown = new AppError("Domain API request failed with status 500.", 502)

    const res = await request(app).get("/next")

    expect(res.status).toBe(502)
    expect(res.body).toEqual({ message: "Domain API request failed with status 500." })
  })
})

describe("errorHandler: the body of the request", () => {
  it("answers 400 for a body that is not valid JSON, and does not log it as a failure of the server", async () => {
    const res = await request(app).post("/echo").set("Content-Type", "application/json").send("{bad json")

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ message: ERROR_INVALID_JSON })
    expect(logged).not.toHaveBeenCalled()
  })

  it("answers 413 for a body above the limit", async () => {
    const res = await request(app)
      .post("/echo")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ text: "a".repeat(200_000) }))

    expect(res.status).toBe(413)
    expect(res.body).toEqual({ message: ERROR_BODY_TOO_LARGE })
  })

  it("still reads a body that is fine", async () => {
    const res = await request(app).post("/echo").send({ a: 1 })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ body: { a: 1 } })
  })

  it("answers with the status of another 4xx error that is meant for the client", async () => {
    thrown = Object.assign(new Error("a teapot"), { status: 418, expose: true })

    const res = await request(app).get("/next")

    expect(res.status).toBe(418)
    expect(res.body).toEqual({ message: ERROR_BAD_REQUEST })
  })

  it("does not show a 4xx error that is not meant for the client: it is a 500 that tells nothing", async () => {
    thrown = Object.assign(new Error("a secret"), { status: 400 })

    const res = await request(app).get("/next")

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ message: ERROR_INTERNAL })
    expect(logged).toHaveBeenCalledTimes(1)
  })

  it("does not take a 5xx error for one that is meant for the client", async () => {
    thrown = Object.assign(new Error("a secret"), { status: 503, expose: true })

    const res = await request(app).get("/next")

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ message: ERROR_INTERNAL })
  })
})

describe("errorHandler: what the database refuses", () => {
  const CASES: [string, number, string][] = [
    [PRISMA_UNIQUE_CONSTRAINT_CODE, 409, ERROR_DUPLICATE],
    [PRISMA_TRANSACTION_CONFLICT_CODE, 409, ERROR_CONFLICT],
    [PRISMA_RECORD_NOT_FOUND_CODE, 404, ERROR_RECORD_NOT_FOUND],
  ]

  it.each(CASES)("answers for the error %s", async (code, status, message) => {
    thrown = databaseError(code)

    const res = await request(app).get("/next")

    expect(res.status).toBe(status)
    expect(res.body).toEqual({ message })
    expect(logged).not.toHaveBeenCalled()
  })

  it("answers 500 for an error of the database that it does not know, and logs it", async () => {
    thrown = databaseError("P2003")

    const res = await request(app).get("/next")

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ message: ERROR_INTERNAL })
    expect(logged).toHaveBeenCalledTimes(1)
  })
})

describe("errorHandler: everything else", () => {
  it("answers 500 with a message that tells nothing, and logs the error and only there", async () => {
    thrown = new Error("connection to db.internal:3306 failed, password=hunter2")

    const res = await request(app).get("/next")

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ message: ERROR_INTERNAL })
    expect(JSON.stringify(res.body)).not.toContain("hunter2")
    expect(logged).toHaveBeenCalledTimes(1)
    expect(logged).toHaveBeenCalledWith(thrown)
  })

  it.each(["next", "sync", "async"])("answers 500 for an error that a route fails with, by way of %s", async (way) => {
    thrown = new Error("boom")

    const res = await request(app).get(`/${way}`)

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ message: ERROR_INTERNAL })
  })

  it("answers 500 for something that is not an Error at all", async () => {
    thrown = "just a string"

    const res = await request(app).get("/next")

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ message: ERROR_INTERNAL })
  })
})

describe("errorHandler: a response that was sent already", () => {
  it("hands the error on, and does not write a second response", () => {
    const error = new Error("too late")
    const next = jest.fn<(err?: unknown) => void>()
    const res = { headersSent: true, status: jest.fn(), json: jest.fn() }

    errorHandler(error, {} as Request, res as unknown as Response, next as unknown as NextFunction)

    expect(next).toHaveBeenCalledWith(error)
    expect(res.status).not.toHaveBeenCalled()
    expect(res.json).not.toHaveBeenCalled()
  })
})

describe("notFoundHandler", () => {
  it.each(["get", "post", "put", "patch", "delete"] as const)(
    "answers 404 as JSON, and not as a page of HTML, for a path that does not exist (%s)",
    async (method) => {
      const res = await request(app)[method]("/nothing/here")

      expect(res.status).toBe(404)
      expect(res.headers["content-type"]).toContain("application/json")
      expect(res.body).toEqual({ message: ERROR_ROUTE_NOT_FOUND })
    },
  )

  it("answers 404 as JSON for a method that the path does not have", async () => {
    const res = await request(app).get("/echo")

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ message: ERROR_ROUTE_NOT_FOUND })
  })
})
