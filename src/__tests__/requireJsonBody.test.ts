import { describe, it, expect, jest } from "@jest/globals"
import express from "express"
import request from "supertest"
import { requireJsonBody } from "../middleware/requireJsonBody.middleware.js"
import { errorHandler } from "../middleware/errorHandler.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import { ERROR_BODY_FIELD, ERROR_BODY_NOT_OBJECT } from "../constants/errors.js"

// A route with the real parser of the body and the real middleware: what is checked is who gets through to the controller, and what the
// others are told.
const handled = jest.fn<() => void>()

const app = express()
app.use(express.json())
app.post("/x", requireJsonBody, (req, res) => {
  handled()
  res.status(200).json({ body: req.body })
})
app.use(errorHandler)

const REFUSED = {
  message: VALIDATION_ERROR_MESSAGE,
  errors: { [ERROR_BODY_FIELD]: [ERROR_BODY_NOT_OBJECT] },
}

describe("requireJsonBody", () => {
  it("lets an object through to the controller", async () => {
    const res = await request(app).post("/x").send({ a: 1 })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ body: { a: 1 } })
    expect(handled).toHaveBeenCalledTimes(1)
  })

  it("lets an empty object through: the validator of the controller says what is missing", async () => {
    const res = await request(app).post("/x").send({})

    expect(res.status).toBe(200)
    expect(handled).toHaveBeenCalledTimes(1)
  })

  it("answers 400, with the body named, when there is no body, and never reaches the controller", async () => {
    const res = await request(app).post("/x")

    expect(res.status).toBe(400)
    expect(res.body).toEqual(REFUSED)
    expect(Object.keys(res.body.errors)).toEqual([ERROR_BODY_FIELD])
    expect(handled).not.toHaveBeenCalled()
  })

  it("answers 400 for a JSON array", async () => {
    const res = await request(app).post("/x").send([])

    expect(res.status).toBe(400)
    expect(res.body).toEqual(REFUSED)
    expect(handled).not.toHaveBeenCalled()
  })

  it.each(["text/plain", "application/x-www-form-urlencoded"])(
    "answers 400 for a body that the parser did not read (%s)",
    async (type) => {
      const res = await request(app).post("/x").set("Content-Type", type).send("a=1")

      expect(res.status).toBe(400)
      expect(res.body).toEqual(REFUSED)
      expect(handled).not.toHaveBeenCalled()
    },
  )
})
