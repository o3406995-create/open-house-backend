import { describe, it, expect } from "@jest/globals"
import { spawnSync } from "node:child_process"
import path from "node:path"
import {
  LOCAL_DATABASE_ERROR_INVALID,
  LOCAL_DATABASE_ERROR_MISSING,
  LOCAL_DATABASE_ERROR_PRODUCTION,
  LOCAL_DATABASE_ERROR_REMOTE,
} from "../helper/localDatabase.js"

// The script is run as it is run by npm, with an address that must be refused. None of these reaches a database: the check is
// the first thing that the script does, so what is looked at here is what is said, and that the address is never said.
const root = path.resolve(import.meta.dirname, "../..")
const tsx = path.join(root, "node_modules", ".bin", "tsx")

function run(env: Record<string, string>) {
  const result = spawnSync(tsx, ["src/scripts/seedDev.ts"], {
    cwd: root,
    encoding: "utf8",
    // APP_ENV points at a file that does not exist, so that the real env/local.env of a computer is not read
    env: { PATH: process.env.PATH ?? "", APP_ENV: "none", ...env },
  })

  return { status: result.status, output: `${result.stdout}${result.stderr}` }
}

describe("npm run seed:dev, before anything is written", () => {
  it.each([
    ["is missing", {}, LOCAL_DATABASE_ERROR_MISSING],
    ["is not an address", { DATABASE_URL: "hunter2 not a url" }, LOCAL_DATABASE_ERROR_INVALID],
    ["is somewhere else", { DATABASE_URL: "mysql://root:hunter2@db.example.com:3306/openhouse" }, LOCAL_DATABASE_ERROR_REMOTE],
    ["is for production", { DATABASE_URL: "mysql://root:hunter2@localhost:3306/openhouse", NODE_ENV: "production" }, LOCAL_DATABASE_ERROR_PRODUCTION],
  ])("stops with the message of the check when the address %s, and never prints the address", (_name, env, message) => {
    const { status, output } = run(env)

    expect(status).toBe(1)
    expect(output).toContain(message)
    expect(output).not.toContain("hunter2")
    expect(output).not.toContain("db.example.com")
  }, 30000)
})
