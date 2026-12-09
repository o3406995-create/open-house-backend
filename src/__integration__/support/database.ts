import { prisma } from "../../lib/prisma.js"
import { assertTestDatabaseName } from "./testDatabase.js"

// The name of the database that the connection really uses, asked from the server (not taken from the environment)
async function currentDatabaseName(): Promise<string | null> {
  const rows = await prisma.$queryRaw<{ name: string | null }[]>`SELECT DATABASE() AS name`
  return rows[0]?.name ?? null
}

// Empties every table (the table of the migrations stays) and starts the numbering again, so that each test begins with an empty database.
export async function resetDatabase(): Promise<void> {
  // Second check, on the connection itself: nothing is emptied in a database whose name does not end with "_test"
  assertTestDatabaseName(await currentDatabaseName())

  const tables = await prisma.$queryRaw<{ name: string }[]>`
    SELECT TABLE_NAME AS name
    FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' AND TABLE_NAME <> '_prisma_migrations'
  `

  // One connection for all the statements: the switch of the foreign key checks belongs to the connection
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS = 0")
    for (const { name } of tables) {
      await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${name.replace(/`/g, "``")}\``)
    }
    await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS = 1")
  })
}

export async function closeDatabase(): Promise<void> {
  await prisma.$disconnect()
}

export { currentDatabaseName }
