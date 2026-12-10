import "../lib/loadEnv.js"
import { prisma } from "../lib/prisma.js"
import { assertLocalDatabase } from "../helper/localDatabase.js"
import { devSeedRepository } from "../repositories/devSeed.repository.js"
import { DEMO_PASSWORD, allDemoAccounts } from "../mock-data/devSeedData.js"

// npm run seed:dev            makes the demo data (it can be run again: nothing is written twice)
// npm run seed:dev -- --reset removes the demo accounts and what hangs on them, then makes them again
const RESET_FLAG = "--reset"

async function main() {
  // Before anything is read or written
  assertLocalDatabase(process.env.DATABASE_URL, process.env.NODE_ENV)

  if (process.argv.includes(RESET_FLAG)) {
    const removed = await devSeedRepository.reset()
    console.log(`Removed ${removed.accounts} demo accounts and ${removed.agencies} demo agencies.`)
  }

  const summary = await devSeedRepository.seed()
  console.log("Demo data is ready:")
  console.table(summary)

  console.log(`Every demo account has the password ${DEMO_PASSWORD}`)
  console.table(
    allDemoAccounts()
      .filter((account) => !account.email.startsWith("buyer"))
      .map((account) => ({ role: account.role, status: account.status, email: account.email, name: account.name })),
  )
}

main()
  .catch((err: unknown) => {
    console.error("Failed to seed the demo data:", err instanceof Error ? err.message : err)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
