import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"

// Prisma is replaced with a fake, so these tests check what is asked of the database. The repository is loaded AFTER the
// fake is registered (see savedProperty.service.test.ts for why).
const mockFindFirst = jest.fn<(args: unknown) => Promise<unknown>>()
const mockUpdateMany = jest.fn<(args: unknown) => Promise<{ count: number }>>()

let userRepository: typeof import("../repositories/user.repository.js").userRepository

beforeAll(async () => {
  jest.doMock("../lib/prisma.js", () => ({
    prisma: {
      user: {
        findFirst: (args: unknown) => mockFindFirst(args),
        updateMany: (args: unknown) => mockUpdateMany(args),
      },
    },
  }))

  const loaded = await import("../repositories/user.repository.js")
  userRepository = loaded.userRepository
})

beforeEach(() => {
  mockFindFirst.mockReset()
  mockFindFirst.mockResolvedValue(null)
  mockUpdateMany.mockReset()
  mockUpdateMany.mockResolvedValue({ count: 1 })
})

const whereOf = () => (mockFindFirst.mock.calls[0]?.[0] as { where: Record<string, unknown> }).where

describe("userRepository.findActiveById", () => {
  it("asks for the account with this id that is not deleted and whose status is active", async () => {
    await userRepository.findActiveById(7)

    expect(mockFindFirst).toHaveBeenCalledTimes(1)
    expect(whereOf()).toEqual({ user_id: 7, is_deleted: false, status: "ACTIVE" })
  })

  it("does not ask for the role or the e-mail: every kind of account is found", async () => {
    await userRepository.findActiveById(7)

    expect(Object.keys(whereOf()).sort()).toEqual(["is_deleted", "status", "user_id"])
  })

  it("answers what the database answers", async () => {
    const user = { user_id: 7, role: "AGENT" }
    mockFindFirst.mockResolvedValue(user)

    await expect(userRepository.findActiveById(7)).resolves.toEqual(user)
  })

  it("answers null when no account matches: deleted, disabled or not there", async () => {
    await expect(userRepository.findActiveById(7)).resolves.toBeNull()
  })
})

describe("userRepository.softDelete", () => {
  const argsOf = () =>
    mockUpdateMany.mock.calls[0]?.[0] as { where: Record<string, unknown>; data: Record<string, unknown> }

  it("matches only an account with this id that is not deleted and is not an admin", async () => {
    await userRepository.softDelete(7)

    expect(argsOf().where).toEqual({ user_id: 7, is_deleted: false, role: { not: "ADMIN" } })
  })

  it("writes is_deleted and deleted_at together, and nothing else", async () => {
    await userRepository.softDelete(7)

    expect(Object.keys(argsOf().data).sort()).toEqual(["deleted_at", "is_deleted"])
    expect(argsOf().data.is_deleted).toBe(true)
    expect(argsOf().data.deleted_at).toBeInstanceOf(Date)
  })

  it("writes the moment of the deletion as now", async () => {
    const before = Date.now()

    await userRepository.softDelete(7)

    const at = (argsOf().data.deleted_at as Date).getTime()

    expect(at).toBeGreaterThanOrEqual(before)
    expect(at).toBeLessThanOrEqual(Date.now())
  })

  it("answers true when a row was changed", async () => {
    mockUpdateMany.mockResolvedValue({ count: 1 })

    await expect(userRepository.softDelete(7)).resolves.toBe(true)
  })

  it("answers false when no row matched: not there, deleted already, or an admin", async () => {
    mockUpdateMany.mockResolvedValue({ count: 0 })

    await expect(userRepository.softDelete(7)).resolves.toBe(false)
  })

  it("is one statement that checks and writes at once: it does not read first", async () => {
    await userRepository.softDelete(7)

    expect(mockUpdateMany).toHaveBeenCalledTimes(1)
    expect(mockFindFirst).not.toHaveBeenCalled()
  })

  it("passes an error of the database on", async () => {
    mockUpdateMany.mockRejectedValue(new Error("database is down"))

    await expect(userRepository.softDelete(7)).rejects.toThrow("database is down")
  })
})
