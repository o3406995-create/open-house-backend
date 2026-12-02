import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import { USER_ERROR_ADMIN_PROTECTED, USER_ERROR_NOT_FOUND } from "../constants/user.js"

// The repository is replaced with a fake, so these tests never touch the database. The service is loaded AFTER the fake is
// registered (see savedProperty.service.test.ts for why).
const mockFindById = jest.fn<(userId: number) => Promise<unknown>>()
const mockSoftDelete = jest.fn<(userId: number) => Promise<boolean>>()

let userAccountService: typeof import("../services/userAccount.service.js").userAccountService

beforeAll(async () => {
  jest.doMock("../repositories/user.repository.js", () => ({
    userRepository: {
      findById: (userId: number) => mockFindById(userId),
      softDelete: (userId: number) => mockSoftDelete(userId),
    },
  }))

  const loaded = await import("../services/userAccount.service.js")
  userAccountService = loaded.userAccountService
})

const account = (extra: Record<string, unknown> = {}) => ({ user_id: 12, role: "AGENT", is_deleted: false, ...extra })

beforeEach(() => {
  mockFindById.mockReset()
  mockSoftDelete.mockReset()
  mockFindById.mockResolvedValue(account())
  mockSoftDelete.mockResolvedValue(true)
})

describe("userAccountService.getManageableUser", () => {
  it.each(["USER", "AGENT"])("answers the account of a %s that is not deleted", async (role) => {
    const found = account({ role })
    mockFindById.mockResolvedValue(found)

    await expect(userAccountService.getManageableUser(12)).resolves.toEqual(found)
  })

  it("asks for the account with this id", async () => {
    await userAccountService.getManageableUser(12)

    expect(mockFindById).toHaveBeenCalledTimes(1)
    expect(mockFindById).toHaveBeenCalledWith(12)
  })

  it.each([0, -1, 1.5, Number.NaN])("answers 404 for the id %j, and does not ask the database", async (id) => {
    await expect(userAccountService.getManageableUser(id)).rejects.toMatchObject({
      statusCode: 404,
      message: USER_ERROR_NOT_FOUND,
    })
    expect(mockFindById).not.toHaveBeenCalled()
  })

  it("answers 404 when there is no such account", async () => {
    mockFindById.mockResolvedValue(null)

    await expect(userAccountService.getManageableUser(12)).rejects.toMatchObject({
      statusCode: 404,
      message: USER_ERROR_NOT_FOUND,
    })
  })

  it("answers 404 when the account is deleted already", async () => {
    mockFindById.mockResolvedValue(account({ is_deleted: true }))

    await expect(userAccountService.getManageableUser(12)).rejects.toMatchObject({
      statusCode: 404,
      message: USER_ERROR_NOT_FOUND,
    })
  })

  it("answers 403 for an admin: an admin cannot be changed or deleted", async () => {
    mockFindById.mockResolvedValue(account({ role: "ADMIN" }))

    await expect(userAccountService.getManageableUser(12)).rejects.toMatchObject({
      statusCode: 403,
      message: USER_ERROR_ADMIN_PROTECTED,
    })
  })

  it("answers 404, not 403, for an admin that is deleted: it does not say what the account was", async () => {
    mockFindById.mockResolvedValue(account({ role: "ADMIN", is_deleted: true }))

    await expect(userAccountService.getManageableUser(12)).rejects.toMatchObject({
      statusCode: 404,
      message: USER_ERROR_NOT_FOUND,
    })
  })
})

describe("userAccountService.deleteUser", () => {
  it("marks the account as deleted, with one write, and answers nothing", async () => {
    await expect(userAccountService.deleteUser(12)).resolves.toBeUndefined()

    expect(mockSoftDelete).toHaveBeenCalledTimes(1)
    expect(mockSoftDelete).toHaveBeenCalledWith(12)
  })

  it("looks at the account before it writes", async () => {
    await userAccountService.deleteUser(12)

    const [look] = mockFindById.mock.invocationCallOrder
    const [write] = mockSoftDelete.mock.invocationCallOrder

    expect(look).toBeLessThan(write as number)
  })

  it("answers 404 and writes nothing when there is no such account", async () => {
    mockFindById.mockResolvedValue(null)

    await expect(userAccountService.deleteUser(12)).rejects.toMatchObject({ statusCode: 404 })
    expect(mockSoftDelete).not.toHaveBeenCalled()
  })

  it("answers 404 and writes nothing when the account is deleted already", async () => {
    mockFindById.mockResolvedValue(account({ is_deleted: true }))

    await expect(userAccountService.deleteUser(12)).rejects.toMatchObject({ statusCode: 404 })
    expect(mockSoftDelete).not.toHaveBeenCalled()
  })

  it("answers 403 and writes nothing for an admin", async () => {
    mockFindById.mockResolvedValue(account({ role: "ADMIN" }))

    await expect(userAccountService.deleteUser(12)).rejects.toMatchObject({
      statusCode: 403,
      message: USER_ERROR_ADMIN_PROTECTED,
    })
    expect(mockSoftDelete).not.toHaveBeenCalled()
  })

  it("answers 404 when another request deleted the account between the look and the write", async () => {
    mockSoftDelete.mockResolvedValue(false)

    await expect(userAccountService.deleteUser(12)).rejects.toMatchObject({
      statusCode: 404,
      message: USER_ERROR_NOT_FOUND,
    })
  })

  it("passes an error of the look on, and writes nothing", async () => {
    mockFindById.mockRejectedValue(new Error("database is down"))

    await expect(userAccountService.deleteUser(12)).rejects.toThrow("database is down")
    expect(mockSoftDelete).not.toHaveBeenCalled()
  })

  it("passes an error of the write on", async () => {
    mockSoftDelete.mockRejectedValue(new Error("write failed"))

    await expect(userAccountService.deleteUser(12)).rejects.toThrow("write failed")
  })
})
