import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import { AppError } from "../lib/AppError.js"
import { ACCOUNT_ERROR_CONFLICT } from "../constants/account.js"
import { ADMIN_ERROR_EMAIL_TAKEN } from "../constants/admin.js"
import { USER_ERROR_ADMIN_PROTECTED, USER_ERROR_NOT_FOUND } from "../constants/user.js"

// The guard, the repositories and the helpers that tell what kind of error the database gave are fakes; the mapper is the real
// one, so that what leaves the service is what is checked. Whether an error is a clash of a key, or an aborted transaction, is
// decided by helpers: their fakes say yes for an error that carries a marker. The service is loaded AFTER the fakes are
// registered (see savedProperty.service.test.ts for why).
const mockGuard = jest.fn<(userId: number) => Promise<unknown>>()
const mockUpdate = jest.fn<(userId: number, fields: unknown) => Promise<unknown>>()
const mockFindAgentInfo = jest.fn<(userIds: number[]) => Promise<unknown[]>>()

let adminAccountUpdateService: typeof import("../services/adminAccountUpdate.service.js").adminAccountUpdateService

beforeAll(async () => {
  jest.doMock("../services/userAccount.service.js", () => ({
    userAccountService: { getManageableUser: (userId: number) => mockGuard(userId) },
  }))
  jest.doMock("../repositories/adminAccountUpdate.repository.js", () => ({
    adminAccountUpdateRepository: { update: (userId: number, fields: unknown) => mockUpdate(userId, fields) },
  }))
  jest.doMock("../repositories/adminAccount.repository.js", () => ({
    adminAccountRepository: { findAgentInfo: (userIds: number[]) => mockFindAgentInfo(userIds) },
  }))
  jest.doMock("../helper/prismaErrors.js", () => ({
    isUniqueConstraintError: (err: unknown) => (err as { unique?: boolean } | null)?.unique === true,
    isTransactionConflictError: (err: unknown) => (err as { aborted?: boolean } | null)?.aborted === true,
  }))

  const loaded = await import("../services/adminAccountUpdate.service.js")
  adminAccountUpdateService = loaded.adminAccountUpdateService
})

const USER_ROW = {
  user_id: 12,
  name: "Alex",
  email: "alex@example.com",
  phone: null,
  role: "USER",
  status: "ACTIVE",
  created_at: new Date("2026-01-02T03:04:05.000Z"),
}
const AGENT_ROW = { ...USER_ROW, role: "AGENT" }
const INFO = { user_id: 12, agent_id: 5, agency: { agency_id: 3, name: "Riverside Realty" } }

beforeEach(() => {
  mockGuard.mockReset()
  mockUpdate.mockReset()
  mockFindAgentInfo.mockReset()
  mockGuard.mockResolvedValue({ user_id: 12 })
  mockUpdate.mockResolvedValue({ kind: "updated", row: USER_ROW })
  mockFindAgentInfo.mockResolvedValue([])
})

describe("adminAccountUpdateService.update: the guard", () => {
  it("asks the guard for the account with this id, before it writes", async () => {
    await adminAccountUpdateService.update(12, { name: "Blair" })

    expect(mockGuard).toHaveBeenCalledTimes(1)
    expect(mockGuard).toHaveBeenCalledWith(12)

    const [look] = mockGuard.mock.invocationCallOrder
    const [write] = mockUpdate.mock.invocationCallOrder

    expect(look).toBeLessThan(write as number)
  })

  it("answers 403, and writes nothing, for an admin", async () => {
    mockGuard.mockRejectedValue(new AppError(USER_ERROR_ADMIN_PROTECTED, 403))

    await expect(adminAccountUpdateService.update(12, { name: "Blair" })).rejects.toMatchObject({
      statusCode: 403,
      message: USER_ERROR_ADMIN_PROTECTED,
    })
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it("answers 404, and writes nothing, for an account that is not there or is deleted", async () => {
    mockGuard.mockRejectedValue(new AppError(USER_ERROR_NOT_FOUND, 404))

    await expect(adminAccountUpdateService.update(12, { name: "Blair" })).rejects.toMatchObject({
      statusCode: 404,
      message: USER_ERROR_NOT_FOUND,
    })
    expect(mockUpdate).not.toHaveBeenCalled()
  })
})

describe("adminAccountUpdateService.update: the answer", () => {
  it("hands the id and the fields to the repository", async () => {
    await adminAccountUpdateService.update(12, { name: "Blair", status: "DISABLED" })

    expect(mockUpdate).toHaveBeenCalledTimes(1)
    expect(mockUpdate).toHaveBeenCalledWith(12, { name: "Blair", status: "DISABLED" })
  })

  it("answers a user under account, with null for the profile and the agency, and asks nothing about agents", async () => {
    const result = await adminAccountUpdateService.update(12, { name: "Blair" })

    expect(Object.keys(result)).toEqual(["account"])
    expect(result.account).toMatchObject({ userId: 12, role: "USER", agentId: null, agency: null })
    expect(mockFindAgentInfo).not.toHaveBeenCalled()
  })

  it("gives an agent its profile and its agency", async () => {
    mockUpdate.mockResolvedValue({ kind: "updated", row: AGENT_ROW })
    mockFindAgentInfo.mockResolvedValue([INFO])

    const result = await adminAccountUpdateService.update(12, { name: "Blair" })

    expect(mockFindAgentInfo).toHaveBeenCalledWith([12])
    expect(result.account).toMatchObject({
      role: "AGENT",
      agentId: 5,
      agency: { agencyId: 3, name: "Riverside Realty" },
    })
  })

  it("answers null for an agent account that has no profile yet, and does not fail", async () => {
    mockUpdate.mockResolvedValue({ kind: "updated", row: AGENT_ROW })

    const result = await adminAccountUpdateService.update(12, { name: "Blair" })

    expect(result.account).toMatchObject({ role: "AGENT", agentId: null, agency: null })
  })

  it("answers exactly the fields of an item of the list", async () => {
    const result = await adminAccountUpdateService.update(12, { name: "Blair" })

    expect(Object.keys(result.account).sort()).toEqual([
      "agency",
      "agentId",
      "createdAt",
      "email",
      "name",
      "phone",
      "role",
      "status",
      "userId",
    ])
  })

  it("never lets the password out, if a query loaded it by mistake", async () => {
    mockUpdate.mockResolvedValue({ kind: "updated", row: { ...USER_ROW, password_hash: "secret-hash" } })

    const result = await adminAccountUpdateService.update(12, { name: "Blair" })

    expect(JSON.stringify(result)).not.toContain("secret-hash")
  })
})

describe("adminAccountUpdateService.update: errors", () => {
  it("answers 404 when the account was deleted between the guard and the write", async () => {
    mockUpdate.mockResolvedValue({ kind: "not_found" })

    await expect(adminAccountUpdateService.update(12, { name: "Blair" })).rejects.toMatchObject({
      statusCode: 404,
      message: USER_ERROR_NOT_FOUND,
    })
  })

  it("answers 409 when the e-mail belongs to another account", async () => {
    mockUpdate.mockResolvedValue({ kind: "email_taken" })

    await expect(adminAccountUpdateService.update(12, { email: "taken@example.com" })).rejects.toMatchObject({
      statusCode: 409,
      message: ADMIN_ERROR_EMAIL_TAKEN,
    })
  })

  it("answers 409 to try again when two changes clashed on a key", async () => {
    mockUpdate.mockRejectedValue(Object.assign(new Error("duplicate"), { unique: true }))

    await expect(adminAccountUpdateService.update(12, { name: "Blair" })).rejects.toMatchObject({
      statusCode: 409,
      message: ACCOUNT_ERROR_CONFLICT,
    })
  })

  it("answers the same 409 when the database aborted one of two transactions", async () => {
    mockUpdate.mockRejectedValue(Object.assign(new Error("write conflict"), { aborted: true }))

    await expect(adminAccountUpdateService.update(12, { name: "Blair" })).rejects.toMatchObject({
      statusCode: 409,
      message: ACCOUNT_ERROR_CONFLICT,
    })
  })

  it("passes any other error on as it is", async () => {
    mockUpdate.mockRejectedValue(new Error("database is down"))

    await expect(adminAccountUpdateService.update(12, { name: "Blair" })).rejects.toThrow("database is down")
  })
})
