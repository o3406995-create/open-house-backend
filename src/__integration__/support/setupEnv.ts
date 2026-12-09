import { resolveTestDatabaseUrl } from "./testDatabase.js"

// Runs before every test file, before the application is loaded (Jest "setupFiles"). The application reads these when it is imported.
// The test database replaces whatever DATABASE_URL was (the loader of the environment keeps a DATABASE_URL that is already set).
process.env.DATABASE_URL = resolveTestDatabaseUrl()
// The mock provider: no call to Domain, and no credentials needed
process.env.PROPERTY_DATA_SOURCE = "mock"
// Never a real secret
process.env.JWT_SECRET = "integration-test-secret"
// The application logs an info line for every listing it reads; it hides real failures in the output (console.error stays)
console.info = () => {}
