import { describe, it, expect } from "@jest/globals"
import {
  assertLocalDatabase,
  LOCAL_DATABASE_ERROR_INVALID,
  LOCAL_DATABASE_ERROR_MISSING,
  LOCAL_DATABASE_ERROR_PRODUCTION,
  LOCAL_DATABASE_ERROR_REMOTE,
} from "../helper/localDatabase.js"

describe("assertLocalDatabase", () => {
  it.each([
    "mysql://root:secret@localhost:3306/openhouse",
    "mysql://root:secret@127.0.0.1:3306/openhouse",
    "mysql://root:secret@[::1]:3306/openhouse",
    "mysql://root:secret@LOCALHOST/openhouse",
    "mysql://root@localhost/openhouse",
  ])("accepts a database on this computer: %s", (url) => {
    expect(() => assertLocalDatabase(url, "development")).not.toThrow()
    expect(() => assertLocalDatabase(url)).not.toThrow()
  })

  it.each([
    "mysql://user:secret@gateway01.ap-southeast-1.prod.aws.tidbcloud.com:4000/openhouse",
    "mysql://root:secret@10.0.0.5:3306/openhouse",
    "mysql://root:secret@localhost.example.com:3306/openhouse",
    "mysql://root:secret@127.0.0.1.example.com:3306/openhouse",
    "mysql://localhost:secret@db.example.com:3306/openhouse",
  ])("refuses a database that is somewhere else: %s", (url) => {
    expect(() => assertLocalDatabase(url)).toThrow(LOCAL_DATABASE_ERROR_REMOTE)
  })

  it("refuses when NODE_ENV is production, even for a database on this computer", () => {
    expect(() => assertLocalDatabase("mysql://root:secret@localhost/openhouse", "production")).toThrow(LOCAL_DATABASE_ERROR_PRODUCTION)
  })

  it("refuses a missing or an empty address", () => {
    expect(() => assertLocalDatabase(undefined)).toThrow(LOCAL_DATABASE_ERROR_MISSING)
    expect(() => assertLocalDatabase("")).toThrow(LOCAL_DATABASE_ERROR_MISSING)
  })

  it("refuses an address that is not an address", () => {
    expect(() => assertLocalDatabase("not a url")).toThrow(LOCAL_DATABASE_ERROR_INVALID)
  })

  it("never puts the address, with its password, in a message", () => {
    for (const url of ["mysql://user:hunter2@db.example.com:3306/openhouse", "hunter2 not a url"]) {
      let message = ""
      try {
        assertLocalDatabase(url)
      } catch (err) {
        message = (err as Error).message
      }

      expect(message).not.toBe("")
      expect(message).not.toContain("hunter2")
      expect(message).not.toContain("db.example.com")
    }
  })
})
