import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { AccountFields } from "../repositories/accountChange.js"

// Prisma is replaced with a fake, so these tests check what is asked of the database, in which order, and what is done with
// the answers. Every step of the transaction writes its name to a list, so that the order can be checked. The repository is
// loaded AFTER the fake is registered (see savedProperty.service.test.ts for why).
type Call = (args: unknown) => Promise<unknown>

const fake = () => jest.fn<Call>()
type Fake = ReturnType<typeof fake>

const mockFindFirst = fake()
const mockFindUnique = fake()
const mockUpdate = fake()
const mockFindUniqueOrThrow = fake()
const mockTransaction = jest.fn<(run: (client: unknown) => Promise<unknown>) => Promise<unknown>>()

const ALL_FAKES = [mockFindFirst, mockFindUnique, mockUpdate, mockFindUniqueOrThrow]

const calls: string[] = []
const step = (name: string, target: Fake) => (args: unknown) => {
  calls.push(name)
  return target(args)
}

const client = {
  user: {
    findFirst: step("user.findFirst", mockFindFirst),
    findUnique: step("user.findUnique", mockFindUnique),
    update: step("user.update", mockUpdate),
    findUniqueOrThrow: step("user.findUniqueOrThrow", mockFindUniqueOrThrow),
  },
}

let adminAccountUpdateRepository: typeof import("../repositories/adminAccountUpdate.repository.js").adminAccountUpdateRepository

beforeAll(async () => {
  jest.doMock("../lib/prisma.js", () => ({
    prisma: { $transaction: (run: (client: unknown) => Promise<unknown>) => mockTransaction(run) },
  }))

  const loaded = await import("../repositories/adminAccountUpdate.repository.js")
  adminAccountUpdateRepository = loaded.adminAccountUpdateRepository
})

const AFTER = { user_id: 12, role: "USER", marker: "read at the end" }
const SELECT_KEYS = ["created_at", "email", "name", "phone", "role", "status", "user_id"]

beforeEach(() => {
  calls.length = 0
  for (const target of ALL_FAKES) target.mockReset()
  mockTransaction.mockReset()

  mockTransaction.mockImplementation((run) => run(client))
  mockFindFirst.mockResolvedValue({ user_id: 12 })
  mockFindUnique.mockResolvedValue(null)
  mockUpdate.mockResolvedValue(AFTER)
  mockFindUniqueOrThrow.mockResolvedValue(AFTER)
})

const first = (target: Fake) => target.mock.calls[0]?.[0] as Record<string, unknown>
const data = () => first(mockUpdate).data as Record<string, unknown>
const run = (fields: AccountFields) => adminAccountUpdateRepository.update(12, fields)

describe("adminAccountUpdateRepository.update: before anything is written", () => {
  it("runs in one transaction", async () => {
    await run({ name: "Blair" })

    expect(mockTransaction).toHaveBeenCalledTimes(1)
  })

  it("looks for the account with this id that is not deleted and is a USER or an AGENT, and reads only its id", async () => {
    await run({ name: "Blair" })

    expect(first(mockFindFirst).where).toEqual({ user_id: 12, is_deleted: false, role: { in: ["USER", "AGENT"] } })
    expect(first(mockFindFirst).select).toEqual({ user_id: true })
  })

  it("never has an admin in what it looks for", async () => {
    await run({ name: "Blair" })

    expect(JSON.stringify(first(mockFindFirst))).not.toContain("ADMIN")
  })

  it("answers not_found and writes nothing when there is no such account, a deleted one, or an admin", async () => {
    mockFindFirst.mockResolvedValue(null)

    await expect(run({ name: "Blair" })).resolves.toEqual({ kind: "not_found" })
    expect(calls).toEqual(["user.findFirst"])
  })

  it("answers email_taken and writes nothing when the e-mail belongs to another account", async () => {
    mockFindUnique.mockResolvedValue({ user_id: 99 })

    await expect(run({ email: "taken@example.com", name: "Blair" })).resolves.toEqual({ kind: "email_taken" })
    expect(first(mockFindUnique).where).toEqual({ email: "taken@example.com" })
    expect(calls).toEqual(["user.findFirst", "user.findUnique"])
  })

  it("does not call the e-mail taken when it is the e-mail of the same account", async () => {
    mockFindUnique.mockResolvedValue({ user_id: 12 })

    const result = await run({ email: "alex@example.com" })

    expect(result.kind).toBe("updated")
    expect(data()).toEqual({ email: "alex@example.com" })
  })

  it("does not look at the e-mails when none is given", async () => {
    await run({ name: "Blair" })

    expect(mockFindUnique).not.toHaveBeenCalled()
  })
})

describe("adminAccountUpdateRepository.update: what is written", () => {
  it("writes only the fields that are given, to the account with this id", async () => {
    await run({ name: "Blair", status: "DISABLED" })

    expect(first(mockUpdate).where).toEqual({ user_id: 12 })
    expect(data()).toEqual({ name: "Blair", status: "DISABLED" })
  })

  it("writes null: it empties the phone", async () => {
    await run({ phone: null })

    expect(data()).toEqual({ phone: null })
  })

  it("never writes the password or the role", async () => {
    await run({ name: "Blair", password_hash: "secret", role: "ADMIN" } as unknown as AccountFields)

    expect(Object.keys(data())).toEqual(["name"])
    expect(JSON.stringify(data())).not.toMatch(/password|role|secret|ADMIN/)
  })

  it("reads the account back with these columns and nothing else: no password", async () => {
    await run({ name: "Blair" })

    const select = first(mockUpdate).select as Record<string, unknown>

    expect(Object.keys(select).sort()).toEqual(SELECT_KEYS)
    expect(Object.keys(select)).not.toContain("password_hash")
  })

  it("answers updated with the account as the write read it back", async () => {
    await expect(run({ name: "Blair" })).resolves.toEqual({ kind: "updated", row: AFTER })
  })

  it("sends no write at all when there is nothing to write, and only reads the account", async () => {
    const result = await run({})

    expect(result).toEqual({ kind: "updated", row: AFTER })
    expect(calls).toEqual(["user.findFirst", "user.findUniqueOrThrow"])
    expect(first(mockFindUniqueOrThrow).where).toEqual({ user_id: 12 })
    expect(Object.keys(first(mockFindUniqueOrThrow).select as Record<string, unknown>).sort()).toEqual(SELECT_KEYS)
  })

  it("runs the steps in this order: the look, the e-mail, the write", async () => {
    await run({ email: "blair@example.com", name: "Blair" })

    expect(calls).toEqual(["user.findFirst", "user.findUnique", "user.update"])
  })

  it("passes an error of a step on", async () => {
    mockUpdate.mockRejectedValue(new Error("boom"))

    await expect(run({ name: "Blair" })).rejects.toThrow("boom")
  })
})
