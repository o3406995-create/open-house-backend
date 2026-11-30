import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import express, { type Express, type Request, type Response } from "express"
import request from "supertest"

// The real route with a fake controller: what is tested is who gets through and which handler answers. The
// list of agencies is public, so there is no login anywhere in this app, and a request with none must get
// through. The route is loaded AFTER the fake is registered (see savedProperty.service.test.ts for why).
const handled = jest.fn<() => void>()

let app: Express

beforeAll(async () => {
  jest.doMock("../controllers/agencyDirectory.controller.js", () => ({
    agencyDirectoryController: {
      list: (_req: Request, res: Response) => {
        handled()
        res.status(200).json({ handler: "list" })
      },
    },
  }))

  const { default: agencyRoutes } = await import("../routes/agency.routes.js")

  app = express()
  app.use("/api/agencies", agencyRoutes)
})

beforeEach(() => {
  handled.mockReset()
})

describe("GET /api/agencies", () => {
  it("answers without any login, and reaches the controller", async () => {
    const res = await request(app).get("/api/agencies?area=4101")

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ handler: "list" })
    expect(handled).toHaveBeenCalledTimes(1)
  })

  it("does not mind a login cookie that is not valid", async () => {
    const res = await request(app).get("/api/agencies?area=4101").set("Cookie", "token=not-a-token")

    expect(res.status).toBe(200)
    expect(handled).toHaveBeenCalledTimes(1)
  })

  it.each(["post", "put", "patch", "delete"] as const)("has no route for %s", async (method) => {
    const res = await request(app)[method]("/api/agencies")

    expect(res.status).toBe(404)
    expect(handled).not.toHaveBeenCalled()
  })

  it("has no route for a path below it", async () => {
    const res = await request(app).get("/api/agencies/12")

    expect(res.status).toBe(404)
    expect(handled).not.toHaveBeenCalled()
  })
})
