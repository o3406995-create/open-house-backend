import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import express, { type Express, type Request, type Response } from "express"
import request from "supertest"

// The real routes with fake controllers, mounted the way server.ts mounts them (both under /api/agents): what is
// tested is who gets through and which handler answers. The profile is public, so there is no login anywhere in
// this app, and a request with none must get through. The routes are loaded AFTER the fakes are registered (see
// savedProperty.service.test.ts for why).
const handled = jest.fn<(name: string) => void>()

const handler = (name: string) => (_req: Request, res: Response) => {
  handled(name)
  res.status(200).json({ handler: name })
}

let app: Express

beforeAll(async () => {
  jest.doMock("../controllers/agentDirectory.controller.js", () => ({
    agentDirectoryController: { list: handler("list") },
  }))
  jest.doMock("../controllers/agentProfile.controller.js", () => ({
    agentProfileController: { get: handler("get") },
  }))

  const { default: directoryRoutes } = await import("../routes/agentDirectory.routes.js")
  const { default: profileRoutes } = await import("../routes/agentProfile.routes.js")

  app = express()
  app.use("/api/agents", directoryRoutes)
  app.use("/api/agents", profileRoutes)
})

beforeEach(() => {
  handled.mockReset()
})

describe("GET /api/agents/:id", () => {
  it("answers without any login, and reaches the controller of the profile", async () => {
    const res = await request(app).get("/api/agents/12")

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ handler: "get" })
    expect(handled).toHaveBeenCalledTimes(1)
    expect(handled).toHaveBeenCalledWith("get")
  })

  it("does not mind a login cookie that is not valid", async () => {
    const res = await request(app).get("/api/agents/12").set("Cookie", "token=not-a-token")

    expect(res.status).toBe(200)
    expect(handled).toHaveBeenCalledWith("get")
  })

  it.each(["post", "put", "patch", "delete"] as const)("has no route for %s", async (method) => {
    const res = await request(app)[method]("/api/agents/12")

    expect(res.status).toBe(404)
    expect(handled).not.toHaveBeenCalled()
  })

  it("has no route for a path below the id", async () => {
    const res = await request(app).get("/api/agents/12/other")

    expect(res.status).toBe(404)
    expect(handled).not.toHaveBeenCalled()
  })
})

describe("the two routes under /api/agents", () => {
  it("sends a request with a query to the list, and not to the profile", async () => {
    const res = await request(app).get("/api/agents?area=4101")

    expect(res.body).toEqual({ handler: "list" })
    expect(handled).toHaveBeenCalledTimes(1)
    expect(handled).toHaveBeenCalledWith("list")
  })

  it("sends a request with an id to the profile, and not to the list", async () => {
    const res = await request(app).get("/api/agents/12?area=4101")

    expect(res.body).toEqual({ handler: "get" })
    expect(handled).toHaveBeenCalledTimes(1)
    expect(handled).toHaveBeenCalledWith("get")
  })
})
