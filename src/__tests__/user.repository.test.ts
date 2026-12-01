import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"

// Prisma is replaced with a fake, so these tests check what is asked of the database. The repository is loaded AFTER the
// fake is registered (see savedProperty.service.test.ts for why).
const mockFindFirst = jest.fn<(args: unknown) => Promise<unknown>>()

let userRepository: typeof import("../repositories/user.repository.js").userRepository

beforeAll(async () => {
  jest.doMock("../lib/prisma.js", () => ({
    prisma: { user: { findFirst: (args: unknown) => mockFindFirst(args) } },
  }))

  const loaded = await import("../repositories/user.repository.js")
  userRepository = loaded.userRepository
})

beforeEach(() => {
  mockFindFirst.mockReset()
  mockFindFirst.mockResolvedValue(null)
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
