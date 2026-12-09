import { execFileSync } from "node:child_process"
import { databaseNameOf, resolveTestDatabaseUrl } from "./support/testDatabase.js"

// Run once before the integration tests (see "test:integration" in package.json): checks that the database is a test database on this
// computer and brings its tables up to date with the migrations. The database itself must exist already (an empty one is enough).
const url = resolveTestDatabaseUrl()
console.log(`Test database: ${databaseNameOf(url)} (migrations are applied)`)

execFileSync("npx", ["prisma", "migrate", "deploy"], {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: url },
})
