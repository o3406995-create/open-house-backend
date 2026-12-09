import { readFileSync } from "node:fs"
import dotenv from "dotenv"

// Which database the integration tests may use, and the checks that keep them away from every other one.
//
// The tests empty every table before each test, so they must never reach the development database or a hosted one. Two rules, both checked
// before anything is written:
//   1. the server is on this computer (or in a container that the runner started: localhost)
//   2. the name of the database ends with "_test"
export const TEST_DATABASE_SUFFIX = "_test"
export const LOCAL_DATABASE_HOSTS = ["localhost", "127.0.0.1", "[::1]", "::1"]

export function databaseNameOf(url: string): string {
  return new URL(url).pathname.replace(/^\//, "")
}

export function assertTestDatabaseName(name: string | null | undefined): void {
  if (!name || !name.endsWith(TEST_DATABASE_SUFFIX)) {
    throw new Error(
      `Refusing to use the database "${name ?? ""}" for the integration tests: its name must end with "${TEST_DATABASE_SUFFIX}".`,
    )
  }
}

export function assertSafeTestDatabase(url: string): void {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error("The URL of the test database is not valid.")
  }

  if (!LOCAL_DATABASE_HOSTS.includes(parsed.hostname.toLowerCase())) {
    throw new Error(
      `Refusing to use the server "${parsed.hostname}" for the integration tests: it must be on this computer (${LOCAL_DATABASE_HOSTS.join(", ")}).`,
    )
  }
  assertTestDatabaseName(databaseNameOf(url))
}

// The URL of the database that is used for the tests:
//   - TEST_DATABASE_URL, when it is set (this is what the CI sets)
//   - otherwise the database of the local development, with "_test" added to its name (openhouse -> openhouse_test)
export function resolveTestDatabaseUrl(
  env: NodeJS.ProcessEnv = process.env,
  readLocalEnvFile: () => string = () => readFileSync("env/local.env", "utf8"),
): string {
  let url = env.TEST_DATABASE_URL

  if (!url) {
    let base = env.DATABASE_URL
    if (!base) {
      try {
        base = dotenv.parse(readLocalEnvFile()).DATABASE_URL
      } catch {
        base = undefined
      }
    }
    if (!base) {
      throw new Error("No test database: set TEST_DATABASE_URL, or DATABASE_URL in env/local.env (the name of the database gets _test added).")
    }

    const derived = new URL(base)
    const name = derived.pathname.replace(/^\//, "")
    derived.pathname = `/${name.endsWith(TEST_DATABASE_SUFFIX) ? name : `${name}${TEST_DATABASE_SUFFIX}`}`
    url = derived.toString()
  }

  assertSafeTestDatabase(url)
  return url
}
