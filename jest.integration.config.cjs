/** @type {import('jest').Config} */
// The integration tests: the real application against a real test database (see src/__integration__). Run with "npm run test:integration".
// The ordinary "npm test" does not run them (jest.config.cjs ignores this folder), so it needs no database.
module.exports = {
  testEnvironment: "node",
  testMatch: ["<rootDir>/src/__integration__/**/*.int.test.ts"],
  transform: {
    "^.+\\.ts$": [
      "@swc/jest",
      {
        jsc: { parser: { syntax: "typescript" }, target: "es2022" },
        module: { type: "commonjs" },
      },
    ],
  },
  moduleNameMapper: {
    // Sources import "./x.js" while the file on disk is x.ts
    "^(\\.{1,2}/.*)\\.js$": "$1",
    // The query engine of Prisma is loaded with import() of two .mjs files, which Jest (CommonJS) cannot run. Each has a CommonJS twin with
    // the same exports, next to it.
    "query_compiler_fast_bg\\.mysql(\\.wasm-base64)?\\.mjs$": "<rootDir>/node_modules/@prisma/client/runtime/query_compiler_fast_bg.mysql$1.js",
  },
  // Sets the environment (test database, mock provider) before the application is loaded
  setupFiles: ["<rootDir>/src/__integration__/support/setupEnv.ts"],
  // All the files share one database: one test file at a time
  maxWorkers: 1,
  testTimeout: 30000,
}
