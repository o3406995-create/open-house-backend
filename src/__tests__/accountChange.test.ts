import { describe, it, expect, jest, beforeEach } from "@jest/globals"
import { accountColumns, emailTakenByAnother, type AccountFields } from "../repositories/accountChange.js"

const findOwner = jest.fn<(email: string) => Promise<{ user_id: number } | null>>()

beforeEach(() => {
  findOwner.mockReset()
  findOwner.mockResolvedValue(null)
})

describe("emailTakenByAnother", () => {
  it("asks nothing, and answers false, when no e-mail is given", async () => {
    await expect(emailTakenByAnother(findOwner, 12, undefined)).resolves.toBe(false)
    expect(findOwner).not.toHaveBeenCalled()
  })

  it("asks who owns the e-mail", async () => {
    await emailTakenByAnother(findOwner, 12, "alex@example.com")

    expect(findOwner).toHaveBeenCalledTimes(1)
    expect(findOwner).toHaveBeenCalledWith("alex@example.com")
  })

  it("answers true when another account owns it", async () => {
    findOwner.mockResolvedValue({ user_id: 99 })

    await expect(emailTakenByAnother(findOwner, 12, "alex@example.com")).resolves.toBe(true)
  })

  it("answers false when nobody owns it", async () => {
    await expect(emailTakenByAnother(findOwner, 12, "alex@example.com")).resolves.toBe(false)
  })

  it("answers false when the owner is the same account", async () => {
    findOwner.mockResolvedValue({ user_id: 12 })

    await expect(emailTakenByAnother(findOwner, 12, "alex@example.com")).resolves.toBe(false)
  })

  it("passes an error of the database on", async () => {
    findOwner.mockRejectedValue(new Error("database is down"))

    await expect(emailTakenByAnother(findOwner, 12, "alex@example.com")).rejects.toThrow("database is down")
  })
})

describe("accountColumns", () => {
  it("keeps only the fields that are given", () => {
    expect(accountColumns({ name: "Blair", status: "DISABLED" })).toEqual({ name: "Blair", status: "DISABLED" })
  })

  it("keeps a phone that is null: it empties the phone", () => {
    expect(accountColumns({ phone: null })).toEqual({ phone: null })
  })

  it("answers an empty object when nothing is given, so that nothing needs to be written", () => {
    expect(accountColumns({})).toEqual({})
    expect(Object.keys(accountColumns({ name: undefined, email: undefined }))).toEqual([])
  })

  it("never has the password or the role, whatever it was handed", () => {
    const fields = { name: "Blair", password_hash: "secret", role: "ADMIN" } as unknown as AccountFields

    expect(Object.keys(accountColumns(fields))).toEqual(["name"])
  })

  it("does not change what it was given", () => {
    const fields: AccountFields = { name: "Blair", phone: undefined }

    accountColumns(fields)

    expect(Object.keys(fields)).toEqual(["name", "phone"])
  })
})

describe("accountColumns: every field", () => {
  it("keeps the name, the e-mail, the phone and the status when all are given", () => {
    const all: AccountFields = { name: "Blair", email: "blair@example.com", phone: "0400 000 000", status: "DISABLED" }

    expect(accountColumns(all)).toEqual(all)
  })
})
