// The databases that the demo data may be written to. The demo accounts have a password that is written in the source, so the
// script that makes them must never reach a database that other people can open (the cloud databases of dev, sit and uat).
export const LOCAL_DATABASE_HOSTS = ["localhost", "127.0.0.1", "[::1]"] as const

export const LOCAL_DATABASE_ERROR_MISSING = "DATABASE_URL is not set."
export const LOCAL_DATABASE_ERROR_INVALID = "DATABASE_URL is not a valid address."
export const LOCAL_DATABASE_ERROR_REMOTE =
  "The demo data is written to a database on this computer only (localhost or 127.0.0.1). This DATABASE_URL points somewhere else."
export const LOCAL_DATABASE_ERROR_PRODUCTION = "The demo data is never written when NODE_ENV is production."

// Throws when the demo data must not be written to this database. The messages never contain the address, which holds the password.
// Only the host name is looked at: a tunnel on this computer that leads to a hosted database looks local and passes.
export function assertLocalDatabase(databaseUrl: string | undefined, nodeEnv?: string): void {
  if (nodeEnv === "production") throw new Error(LOCAL_DATABASE_ERROR_PRODUCTION)
  if (!databaseUrl) throw new Error(LOCAL_DATABASE_ERROR_MISSING)

  let host: string
  try {
    host = new URL(databaseUrl).hostname.toLowerCase()
  } catch {
    throw new Error(LOCAL_DATABASE_ERROR_INVALID)
  }

  if (!(LOCAL_DATABASE_HOSTS as readonly string[]).includes(host)) {
    throw new Error(LOCAL_DATABASE_ERROR_REMOTE)
  }
}
