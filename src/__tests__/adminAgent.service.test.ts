import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import { AGENT_ERROR_NOT_FOUND } from "../constants/agentDirectory.js"
import { ADMIN_ERROR_AGENCY_NOT_FOUND, ADMIN_ERROR_EMAIL_TAKEN } from "../constants/admin.js"
import { AGENT_PROFILE_ERROR_CONFLICT } from "../constants/agentProfile.js"
import type { UpdateAdminAgentInput } from "../validators/adminAgent.validator.js"
import { AppError } from "../lib/AppError.js"
import { USER_ERROR_ADMIN_PROTECTED, USER_ERROR_NOT_FOUND } from "../constants/user.js"

// The repository is replaced with a fake, so these tests never touch the database. The mapper is the real one: what leaves
// the service is what is checked. Whether an error is a clash of a key, or an aborted transaction, is decided by helpers;
// their fakes say yes for an error that carries a marker, so that what is tested is what the service does with the answer.
// The service is loaded AFTER the fakes are registered (see savedProperty.service.test.ts for why).
const mockFindById = jest.fn<(agentId: number) => Promise<unknown>>()
const mockUpdate = jest.fn<(agentId: number, record: unknown) => Promise<unknown>>()
const mockFindUserId = jest.fn<(agentId: number) => Promise<number | null>>()
const mockDeleteUser = jest.fn<(userId: number) => Promise<void>>()

let adminAgentService: typeof import("../services/adminAgent.service.js").adminAgentService

beforeAll(async () => {
  jest.doMock("../repositories/adminAgent.repository.js", () => ({
    adminAgentRepository: {
      findById: (agentId: number) => mockFindById(agentId),
      update: (agentId: number, record: unknown) => mockUpdate(agentId, record),
      findUserId: (agentId: number) => mockFindUserId(agentId),
    },
  }))
  jest.doMock("../services/userAccount.service.js", () => ({
    userAccountService: { deleteUser: (userId: number) => mockDeleteUser(userId) },
  }))
  jest.doMock("../helper/prismaErrors.js", () => ({
    isUniqueConstraintError: (err: unknown) => (err as { unique?: boolean } | null)?.unique === true,
    isTransactionConflictError: (err: unknown) => (err as { aborted?: boolean } | null)?.aborted === true,
  }))

  const loaded = await import("../services/adminAgent.service.js")
  adminAgentService = loaded.adminAgentService
})

const ROW = {
  agent_id: 5,
  bio: null,
  profile_image: null,
  website: null,
  license_number: "LIC-1",
  contact_email: null,
  published: true,
  created_at: new Date("2026-01-02T03:04:05.000Z"),
  updated_at: new Date("2026-02-03T04:05:06.000Z"),
  user: { user_id: 12, name: "Alex Agent", email: "login@example.com", phone: null, status: "ACTIVE" },
  serviceAreas: [{ area: "Toowong" }],
  agency: {
    agency_id: 3,
    name: "Riverside Realty",
    address: null,
    suburb: "West End",
    state: "QLD",
    postcode: "4101",
    phone: null,
    email: null,
    website: null,
  },
}

const NEW_AGENCY = { name: "Riverside Realty", suburb: "West End", state: "QLD", postcode: "4101" }

beforeEach(() => {
  mockFindById.mockReset()
  mockUpdate.mockReset()
  mockFindById.mockResolvedValue(ROW)
  mockUpdate.mockResolvedValue({ kind: "updated", row: ROW })
  mockFindUserId.mockReset()
  mockDeleteUser.mockReset()
  mockFindUserId.mockResolvedValue(12)
  mockDeleteUser.mockResolvedValue(undefined)
})

describe("adminAgentService.get", () => {
  it("asks for the agent with this id", async () => {
    await adminAgentService.get(5)

    expect(mockFindById).toHaveBeenCalledTimes(1)
    expect(mockFindById).toHaveBeenCalledWith(5)
  })

  it("answers the agent under agent, with the fields of the answer and not the columns of the database", async () => {
    const result = await adminAgentService.get(5)

    expect(result).toMatchObject({ agent: { agentId: 5, userId: 12, email: "login@example.com", status: "ACTIVE" } })
    expect(Object.keys(result)).toEqual(["agent"])
    expect(Object.keys(result.agent)).not.toContain("agent_id")
    expect(Object.keys(result.agent)).not.toContain("user")
  })

  it("answers 404 when there is no such agent", async () => {
    mockFindById.mockResolvedValue(null)

    await expect(adminAgentService.get(5)).rejects.toMatchObject({ statusCode: 404, message: AGENT_ERROR_NOT_FOUND })
  })

  it("passes an error of the repository on", async () => {
    mockFindById.mockRejectedValue(new Error("database is down"))

    await expect(adminAgentService.get(5)).rejects.toThrow("database is down")
  })
})

describe("adminAgentService.update: what is handed to the repository", () => {
  const record = () => mockUpdate.mock.calls[0]?.[1] as Record<string, unknown>

  it("hands over the id of the agent", async () => {
    await adminAgentService.update(5, { name: "Blair" })

    expect(mockUpdate).toHaveBeenCalledTimes(1)
    expect(mockUpdate.mock.calls[0]?.[0]).toBe(5)
  })

  it("renames the fields to the columns", async () => {
    const input: UpdateAdminAgentInput = {
      name: "Blair",
      email: "blair@example.com",
      phone: "0400 111 222",
      status: "DISABLED",
      licenseNumber: "LIC-2",
      contactEmail: "c@example.com",
      bio: "Hello",
      profileImage: "https://example.com/a.jpg",
      website: "https://agent.example.com",
      published: false,
      serviceAreas: ["Toowong", "4101"],
    }

    await adminAgentService.update(5, input)

    expect(record()).toEqual({
      name: "Blair",
      email: "blair@example.com",
      phone: "0400 111 222",
      status: "DISABLED",
      license_number: "LIC-2",
      contact_email: "c@example.com",
      bio: "Hello",
      profile_image: "https://example.com/a.jpg",
      website: "https://agent.example.com",
      published: false,
      serviceAreas: ["Toowong", "4101"],
      agency: { kind: "keep" },
    })
  })

  it("leaves a field that was not given out of the record", async () => {
    await adminAgentService.update(5, { status: "DISABLED" })

    expect(record().status).toBe("DISABLED")
    expect(record().name).toBeUndefined()
    expect(record().bio).toBeUndefined()
    expect(record().serviceAreas).toBeUndefined()
  })

  it("hands null over as null, so that the field is emptied", async () => {
    await adminAgentService.update(5, { phone: null, bio: null })

    expect(record().phone).toBeNull()
    expect(record().bio).toBeNull()
  })

  it("hands an empty list of areas over as an empty list", async () => {
    await adminAgentService.update(5, { serviceAreas: [] })

    expect(record().serviceAreas).toEqual([])
  })

  it("keeps the agency when none is given", async () => {
    await adminAgentService.update(5, { name: "Blair" })

    expect(record().agency).toEqual({ kind: "keep" })
  })

  it("asks for a move to an agency that exists when an id is given", async () => {
    await adminAgentService.update(5, { agencyId: 9 })

    expect(record().agency).toEqual({ kind: "existing", agencyId: 9 })
  })

  it("asks for a new agency when one is given", async () => {
    await adminAgentService.update(5, { agency: NEW_AGENCY })

    expect(record().agency).toEqual({ kind: "new", agency: NEW_AGENCY })
  })
})

describe("adminAgentService.update: the answer", () => {
  it("answers the agent under agent, as it is after the change", async () => {
    const result = await adminAgentService.update(5, { name: "Blair" })

    expect(result).toMatchObject({ agent: { agentId: 5, email: "login@example.com" } })
    expect(Object.keys(result)).toEqual(["agent"])
  })

  it("answers 404 when there is no such agent", async () => {
    mockUpdate.mockResolvedValue({ kind: "not_found" })

    await expect(adminAgentService.update(5, { name: "Blair" })).rejects.toMatchObject({
      statusCode: 404,
      message: AGENT_ERROR_NOT_FOUND,
    })
  })

  it("answers 409 when the e-mail belongs to another account", async () => {
    mockUpdate.mockResolvedValue({ kind: "email_taken" })

    await expect(adminAgentService.update(5, { email: "taken@example.com" })).rejects.toMatchObject({
      statusCode: 409,
      message: ADMIN_ERROR_EMAIL_TAKEN,
    })
  })

  it("answers 404 when the agency that was asked for does not exist", async () => {
    mockUpdate.mockResolvedValue({ kind: "agency_not_found" })

    await expect(adminAgentService.update(5, { agencyId: 99 })).rejects.toMatchObject({
      statusCode: 404,
      message: ADMIN_ERROR_AGENCY_NOT_FOUND,
    })
  })

  it("answers 409 to try again when two changes clashed on a key", async () => {
    mockUpdate.mockRejectedValue(Object.assign(new Error("duplicate"), { unique: true }))

    await expect(adminAgentService.update(5, { name: "Blair" })).rejects.toMatchObject({
      statusCode: 409,
      message: AGENT_PROFILE_ERROR_CONFLICT,
    })
  })

  it("answers the same 409 when the database aborted one of two transactions", async () => {
    mockUpdate.mockRejectedValue(Object.assign(new Error("write conflict"), { aborted: true }))

    await expect(adminAgentService.update(5, { name: "Blair" })).rejects.toMatchObject({
      statusCode: 409,
      message: AGENT_PROFILE_ERROR_CONFLICT,
    })
  })

  it("passes any other error on as it is", async () => {
    mockUpdate.mockRejectedValue(new Error("database is down"))

    await expect(adminAgentService.update(5, { name: "Blair" })).rejects.toThrow("database is down")
  })
})

describe("adminAgentService.remove", () => {
  it("asks for the account of the agent with this id", async () => {
    await adminAgentService.remove(5)

    expect(mockFindUserId).toHaveBeenCalledTimes(1)
    expect(mockFindUserId).toHaveBeenCalledWith(5)
  })

  it("deletes the account that it found, and answers nothing", async () => {
    await expect(adminAgentService.remove(5)).resolves.toBeUndefined()

    expect(mockDeleteUser).toHaveBeenCalledTimes(1)
    expect(mockDeleteUser).toHaveBeenCalledWith(12)
  })

  it("answers 404 when there is no such agent, and deletes nothing", async () => {
    mockFindUserId.mockResolvedValue(null)

    await expect(adminAgentService.remove(5)).rejects.toMatchObject({
      statusCode: 404,
      message: AGENT_ERROR_NOT_FOUND,
    })
    expect(mockDeleteUser).not.toHaveBeenCalled()
  })

  it("answers the same 404 when another request deleted the account a moment ago", async () => {
    mockDeleteUser.mockRejectedValue(new AppError(USER_ERROR_NOT_FOUND, 404))

    await expect(adminAgentService.remove(5)).rejects.toMatchObject({
      statusCode: 404,
      message: AGENT_ERROR_NOT_FOUND,
    })
  })

  it("passes on what it does not know, a 403 for an admin included", async () => {
    mockDeleteUser.mockRejectedValue(new AppError(USER_ERROR_ADMIN_PROTECTED, 403))

    await expect(adminAgentService.remove(5)).rejects.toMatchObject({
      statusCode: 403,
      message: USER_ERROR_ADMIN_PROTECTED,
    })
  })

  it("passes an error of the database on, from the look and from the write", async () => {
    mockFindUserId.mockRejectedValue(new Error("database is down"))
    await expect(adminAgentService.remove(5)).rejects.toThrow("database is down")

    mockFindUserId.mockResolvedValue(12)
    mockDeleteUser.mockRejectedValue(new Error("write failed"))
    await expect(adminAgentService.remove(5)).rejects.toThrow("write failed")
  })
})
