import { describe, it, expect } from "@jest/globals"
import {
  assertSafeTestDatabase,
  assertTestDatabaseName,
  databaseNameOf,
  resolveTestDatabaseUrl,
} from "../__integration__/support/testDatabase.js"

// The guard of the integration tests: they empty every table, so they must refuse every database that is not a local one named *_test.
const NO_FILE = () => {
  throw new Error("no file")
}
const LOCAL_ENV_FILE = () => 'DATABASE_URL="mysql://root:secret@127.0.0.1:3306/openhouse"\nJWT_SECRET=x\n'

describe("assertTestDatabaseName", () => {
  it.each([["openhouse_test"], ["x_test"]])("accepts %j", (name) => {
    expect(() => assertTestDatabaseName(name)).not.toThrow()
  })

  it.each([["openhouse"], ["openhouse_test_backup"], ["test"], [""], [null], [undefined]])("refuses %j", (name) => {
    expect(() => assertTestDatabaseName(name)).toThrow(/must end with "_test"/)
  })
})

describe("assertSafeTestDatabase", () => {
  it.each([
    ["mysql://root:pw@127.0.0.1:3306/openhouse_test"],
    ["mysql://root:pw@localhost:3306/openhouse_test"],
    ["mysql://root:pw@LOCALHOST/openhouse_test"],
    ["mysql://root:pw@[::1]:3306/openhouse_test"],
  ])("accepts %s", (url) => {
    expect(() => assertSafeTestDatabase(url)).not.toThrow()
  })

  it.each([
    ["a hosted server", "mysql://u:pw@gateway01.us-east-1.prod.aws.tidbcloud.com:4000/openhouse_test", /must be on this computer/],
    ["another computer", "mysql://root:pw@10.0.0.5:3306/openhouse_test", /must be on this computer/],
    ["a name that is not a test database", "mysql://root:pw@127.0.0.1:3306/openhouse", /must end with/],
    ["no database name", "mysql://root:pw@127.0.0.1:3306/", /must end with/],
    ["a host that only starts like a local one", "mysql://root:pw@localhost.example.com:3306/openhouse_test", /must be on this computer/],
  ])("refuses %s", (_label, url, message) => {
    expect(() => assertSafeTestDatabase(url)).toThrow(message)
  })

  it("refuses text that is not a URL, without writing the text in the error", () => {
    expect(() => assertSafeTestDatabase("not a url, secret-password")).toThrow("The URL of the test database is not valid.")
  })

  it("does not write the password in the error of a refused server", () => {
    let message = ""
    try {
      assertSafeTestDatabase("mysql://root:very-secret-password@10.0.0.5:3306/openhouse_test")
    } catch (error) {
      message = (error as Error).message
    }

    expect(message).not.toContain("very-secret-password")
  })
})

describe("resolveTestDatabaseUrl", () => {
  it("uses TEST_DATABASE_URL when it is set, as it is", () => {
    const url = resolveTestDatabaseUrl({ TEST_DATABASE_URL: "mysql://ci:ci@127.0.0.1:3306/ci_test", DATABASE_URL: "mysql://root:x@127.0.0.1/openhouse" }, NO_FILE)

    expect(url).toBe("mysql://ci:ci@127.0.0.1:3306/ci_test")
  })

  it("adds _test to the name of the development database of the environment, and keeps the rest", () => {
    const url = resolveTestDatabaseUrl({ DATABASE_URL: "mysql://root:p%40ss@127.0.0.1:3306/openhouse?connectionLimit=5" }, NO_FILE)

    expect(databaseNameOf(url)).toBe("openhouse_test")
    expect(url).toContain("root:p%40ss@127.0.0.1:3306")
    expect(url).toContain("connectionLimit=5")
  })

  it("reads the development database from env/local.env when the environment has none", () => {
    const url = resolveTestDatabaseUrl({}, LOCAL_ENV_FILE)

    expect(url).toBe("mysql://root:secret@127.0.0.1:3306/openhouse_test")
  })

  it("does not add _test twice", () => {
    const url = resolveTestDatabaseUrl({ DATABASE_URL: "mysql://root:x@127.0.0.1:3306/openhouse_test" }, NO_FILE)

    expect(databaseNameOf(url)).toBe("openhouse_test")
  })

  it("refuses a TEST_DATABASE_URL that is not safe, and does not fall back to another database", () => {
    expect(() =>
      resolveTestDatabaseUrl({ TEST_DATABASE_URL: "mysql://root:x@127.0.0.1:3306/openhouse", DATABASE_URL: "mysql://root:x@127.0.0.1:3306/openhouse" }, NO_FILE),
    ).toThrow(/must end with/)
  })

  it("refuses a development database that is on another computer, whatever its name becomes", () => {
    expect(() => resolveTestDatabaseUrl({ DATABASE_URL: "mysql://u:x@gateway01.tidbcloud.com:4000/openhouse" }, NO_FILE)).toThrow(/must be on this computer/)
  })

  it("says what to do when there is nothing to start from", () => {
    expect(() => resolveTestDatabaseUrl({}, NO_FILE)).toThrow(/set TEST_DATABASE_URL/)
    expect(() => resolveTestDatabaseUrl({}, () => "JWT_SECRET=x\n")).toThrow(/set TEST_DATABASE_URL/)
  })
})
