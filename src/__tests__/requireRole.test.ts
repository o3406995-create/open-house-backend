import { describe, it, expect, jest } from "@jest/globals"
import type { NextFunction, Response } from "express"
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js"
import {
  requireAdmin,
  requireAdminOrAgent,
  requireAgent,
  requireRole,
  requireUser,
} from "../middleware/requireRole.middleware.js"

type Guard = ReturnType<typeof requireRole>

function check(guard: Guard, userRole?: string) {
  const next = jest.fn<(err?: unknown) => void>()
  guard({ userRole } as unknown as AuthenticatedRequest, {} as Response, next as unknown as NextFunction)
  return next
}

const refusedWith = (statusCode: number, message: string) => expect.objectContaining({ statusCode, message })

describe("requireRole", () => {
  it("answers 401 when the request has no role: nobody has logged in", () => {
    const next = check(requireAdmin)

    expect(next).toHaveBeenCalledTimes(1)
    expect(next).toHaveBeenCalledWith(refusedWith(401, "Not authenticated."))
  })

  it("answers 403 when the role is not one of the allowed", () => {
    const next = check(requireRole("ADMIN"), "USER")

    expect(next).toHaveBeenCalledWith(refusedWith(403, "Insufficient permissions."))
  })

  it("lets a role that is allowed in, and passes on no error", () => {
    const next = check(requireRole("ADMIN", "AGENT"), "AGENT")

    expect(next).toHaveBeenCalledTimes(1)
    expect(next).toHaveBeenCalledWith()
  })

  it("lets nobody in when it is given no roles, and not a role it does not know", () => {
    expect(check(requireRole(), "ADMIN")).toHaveBeenCalledWith(refusedWith(403, "Insufficient permissions."))
    expect(check(requireAdmin, "SUPERUSER")).toHaveBeenCalledWith(refusedWith(403, "Insufficient permissions."))
  })
})

// Every guard against every role
const ROLES = ["USER", "AGENT", "ADMIN"]
const GUARDS: [string, Guard, string[]][] = [
  ["requireAdmin", requireAdmin, ["ADMIN"]],
  ["requireAgent", requireAgent, ["AGENT"]],
  ["requireUser", requireUser, ["USER"]],
  ["requireAdminOrAgent", requireAdminOrAgent, ["ADMIN", "AGENT"]],
]

describe("the guards of each role", () => {
  for (const [name, guard, allowed] of GUARDS) {
    for (const role of ROLES) {
      const passes = allowed.includes(role)

      it(`${name} ${passes ? "lets in" : "refuses with 403"} ${role}`, () => {
        const next = check(guard, role)

        expect(next).toHaveBeenCalledTimes(1)
        if (passes) expect(next).toHaveBeenCalledWith()
        else expect(next).toHaveBeenCalledWith(refusedWith(403, "Insufficient permissions."))
      })
    }
  }
})
