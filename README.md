# Open House backend

REST API for the Open House app: searching property listings, saving properties, planning visits to open houses (My Open Houses), keeping private notes and getting notifications and reminders, plus agent profiles with a public directory, tracked properties with analytics, and admin tools for agents and accounts. Node.js, Express and TypeScript, with Prisma on MySQL (TiDB Cloud when hosted). The frontend is a separate repository.

## Running it locally

1. Install the dependencies: `npm install`.
2. Create a local MySQL database called `openhouse`.
3. Copy the template: `cp .env.example env/local.env`. It holds working local defaults and placeholders: set `DATABASE_URL` to your local MySQL user and password and `JWT_SECRET` to a long random string. `env/local.env` is not committed. With `PROPERTY_DATA_SOURCE=mock` the API serves the built-in mock listings, so no Domain credentials are needed.
4. Create the tables: `npx prisma migrate dev`.
5. Start the API with reload: `npm run dev` (port 3000 unless `PORT` says otherwise).
6. Optional, the first admin: put `ADMIN_SEED_EMAIL` and `ADMIN_SEED_PASSWORD` in `env/local.env` and run `npm run seed:admin`. Users register themselves; an admin creates agent accounts with `POST /api/admin/agents`.

The interactive API documentation is at `http://localhost:3000/api-docs`; the static copy is `openApi.yaml`.

### Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Starts the API with reload, reading `env/local.env` |
| `npm start` | Starts the API without reload |
| `npm run dev:cloud`, `npm run sit`, `npm run uat` | Start with reload using `env/dev.env`, `env/sit.env` or `env/uat.env`. These can point at hosted databases: do not use them for local work |
| `npm run seed:admin` (and `:dev`, `:sit`, `:uat`) | Creates the first admin account in the matching environment |
| `npm run mail:test -- you@example.com` | Sends one test email through the email service. It sends nothing while `EMAIL_PROVIDER` is not `resend` |
| `npm run seed:dev` (add `-- --reset` to remove it) | Fills the local database with demo accounts, agents, saves, open houses and notifications. Local MySQL only |
| `npm test`, `npm run test:watch`, `npm run test:coverage` | Jest |
| `npm run test:integration` | Runs the integration tests against a local MySQL test database (see "Tests and checks") |

## Environment variables

`.env.example` lists the variables with local defaults and placeholder values. `APP_ENV` (default `local`) picks the file `env/<APP_ENV>.env`. The file is not read when `DATABASE_URL` is already set, so a host that supplies the variables itself needs no file.

| Variable | Required | Default | Used for |
|---|---|---|---|
| `DATABASE_URL` | yes | none | MySQL connection string |
| `DATABASE_SSL` | no | off | Set to `true` when the database needs TLS (TiDB Cloud) |
| `JWT_SECRET` | yes | none | Signs and checks the login token |
| `CORS_ORIGIN` | no | `http://localhost:5173,http://localhost:5174` | The origin(s) allowed to call the API from a browser, comma separated |
| `PORT` | no | 3000 | Port the server listens on |
| `API_BASE_URL` | no | `http://localhost:<PORT>` | The server address shown in the API documentation |
| `NODE_ENV` | no | none | `production` makes the login cookie `secure` |
| `APP_ENV` | no | `local` | Chooses `env/<APP_ENV>.env` |
| `PROPERTY_DATA_SOURCE` | no | mock | `domain` serves listings from the Domain API; anything else serves the mock listings |
| `DOMAIN_CLIENT_ID`, `DOMAIN_CLIENT_SECRET` | with `domain` | none | Credentials for the Domain API |
| `DOMAIN_AUTH_URL`, `DOMAIN_API_BASE_URL` | no | the public Domain addresses | Override the Domain endpoints |
| `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD` | for `seed:admin` | none | The first admin account |
| `ADMIN_SEED_NAME` | no | `Admin` | Name of that account |
| `JOB_SECRET` | for the scheduled jobs | none | Secret that the scheduler sends to call `POST /api/internal/jobs/...`. Empty, or shorter than 16 characters, switches the jobs off |
| `REMINDERS_IN_PROCESS` | no | off | `true` makes the server write the reminders itself, once an hour while it is awake (the first run is a minute after it starts, so a host that sleeps runs it after each wake-up). It is for a host where the call from the scheduler below does not always get through. Running both is safe: a reminder is never written twice |
| `EMAIL_PROVIDER` | no | none | `resend` sends real emails through Resend. Anything else sends nothing: the email is only noted in the log, so every feature still works without a key |
| `RESEND_API_KEY` | with `EMAIL_PROVIDER=resend` | none | The Resend API key. A secret: only in `env/local.env` and in the settings of the host, never in a file that is committed |
| `EMAIL_FROM` | no | `onboarding@resend.dev` | The sender of the emails. Resend lets its test address send to the owner of the Resend account only; to send to other people, verify a domain with Resend and use an address on it |
| `CONTACT_EMAIL_TO` | for Contact Us | none | The address that receives what visitors write on the Contact Us page (`POST /api/contact`). A real address of a person: set it on the host and in `env/local.env`, never in a file that is committed. Without it, or when it is not an address, the page answers 503. Resend lets its test sender reach the owner of the Resend account only, so while `EMAIL_FROM` is the default it has to be that address |
| `TEST_DATABASE_URL` | no | `DATABASE_URL` with `_test` added to the database name | The database that `npm run test:integration` empties and fills. It must be on this computer and its name must end with `_test` |

Never commit real values. `.env.example` has local defaults and placeholders only, and `env/dev.env`, `env/sit.env` and `env/uat.env` are committed with placeholder values only: put real values in a copy outside Git or in the host's settings, never in those files.

## Demo data for development

`npm run seed:dev` fills your local database with demo data, so every screen has something to show. It reads `env/local.env` and **refuses to run** unless `DATABASE_URL` points at `localhost`, `127.0.0.1` or `[::1]` and `NODE_ENV` is not `production`. Only the host name is checked, so do not point `localhost` at a tunnel to a hosted database. It can be run again and again: it only fills what is missing and puts changed demo rows back. `npm run seed:dev -- --reset` removes the demo accounts and everything that hangs on them (real accounts are not touched); run it without the flag to fill again. The dates move with the day you run it.

All demo accounts use the password `DemoPassword123!`:

| Role | E-mail | What it shows |
|---|---|---|
| Admin | `dana.admin@example.com` | The account list (22 accounts, more than one page) |
| User | `alex.user@example.com` | Saved listings with notes; open houses today or upcoming, and an attended one; notifications |
| User | `sam.user@example.com` | An open house that was missed (expired) |
| User | `jo.user@example.com` | Nothing yet: every empty state |
| User | `casey.user@example.com` | A disabled account: sign-in returns 403 |
| User | `buyer01.user@example.com` to `buyer14.user@example.com` | Saves and open-house interest that fill the agent figures |
| Agent | `sarah.agent@example.com` | Follows 2 listings, figures for every period; she is the listing agent of `mock-1` (the same contact e-mail), so the details of that listing link to her profile |
| Agent | `james.agent@example.com` | Follows 1 listing |
| Agent | `olivia.agent@example.com` | A published profile with no service areas |
| Agent | `pat.agent@example.com` | A profile that is not published (hidden in the public directory) |

The listings are the built-in mock listings (`mock-1` to `mock-5`), whatever `PROPERTY_DATA_SOURCE` says.

## Property data: mock or Domain

All listing data goes through a provider chosen by `PROPERTY_DATA_SOURCE`.

- **mock** (the default): sample listings from `src/mock-data`, with open houses scheduled relative to today (some coming up, some already past). Nothing external is called.
- **domain**: the Domain API. It needs `DOMAIN_CLIENT_ID` and `DOMAIN_CLIENT_SECRET`. An open house from Domain is identified as `<listing id>-<opening time in seconds>`, so its id stays the same when an earlier one has passed.

Both providers return the same shapes, so nothing else depends on the choice. A saved property and an entry in My Open Houses also keep a snapshot of the listing in the database: My Open Houses answers from the snapshot, and the saved properties list checks the provider and falls back to the snapshot.

A scheduled job keeps the stored snapshots in step with the data source, so they do not go stale when nobody opens a listing: `POST /api/internal/jobs/sync-listings` (every 6 hours, see "Hosted environment"). It reads again the listings that somebody cares about (saved, added to My Open Houses or followed by an agent) and writes what the data source says. A listing that the data source no longer has is marked `OFF_MARKET` (and comes back as `ACTIVE` when it returns), and its open houses that are still to come are cancelled. An open house that is still to come and is no longer listed (a moved one gets a new id with Domain) is cancelled too. Nobody is notified of a cancellation; new open houses notify the people who saved the property, as when it is read on request. A listing that could not be checked is left as it is, and the run stops when ten calls in a row fail.

## Project structure

    prisma/              schema.prisma and the migrations
    openApi.yaml         static API description
    env/                 env/local.env is yours and never committed; dev.env, sit.env and uat.env hold placeholders only
    .github/workflows/   CI (type check, tests, integration tests) and the scheduled jobs (reminders, listing sync)
    src/
      server.ts          starts the server (listens on PORT)
      app.ts             builds the app: middleware and the mounted routes (the tests use this one)
      routes/            paths, middleware, Swagger comments
      controllers/       read and check the request, choose the status code
      validators/        zod schemas
      services/          the rules
      repositories/      the only place that talks to Prisma
      mappers/           database rows and provider data to response shapes
      providers/         the mock and Domain listing sources
      mock-data/         sample listings and the demo data of seed:dev
      middleware/        login check, role checks, job secret, error handler
      helper/ lib/       small helpers; Prisma client, env loading, errors, Swagger
      constants/         every literal value the code uses
      types/             shared types
      scripts/           seedAdmin, seedDev
      generated/         the Prisma client (generated, not committed)
      __tests__/         Jest unit tests
      __integration__/   Jest tests against a real MySQL test database

## API groups

Everything is under `/api`. The login token is an HttpOnly cookie named `token`.

| Group | Path | Who can use it | Routes |
|---|---|---|---|
| Authentication | `/api/auth` | anyone | `POST /register`, `POST /login`, `POST /logout` |
| Current user | `/api/users` | logged in | `GET /me`, `PUT /me/time-zone` |
| Properties | `/api/properties` | logged in | `POST /search`, `GET /:externalId` |
| Saved properties | `/api/saved-properties` | USER | `POST /`, `GET /` (`page`, `pageSize` up to 50), `DELETE /:savedPropertyId` |
| My Open Houses | `/api/my-open-houses` | USER | `POST /`, `GET /` (`timeZone`), `DELETE /:myOpenHouseId`, `PATCH /:myOpenHouseId/attended` |
| Notes | `/api/notes` | USER | `POST /`, `PUT /:noteId`, `DELETE /:noteId` |
| Notifications | `/api/notifications` | USER | `GET /` (`page`, `pageSize`), `PATCH /:notificationId/read` |
| Find agents | `/api/agencies`, `/api/agents` | anyone | `GET /api/agencies` (`area`, required), `GET /api/agents` (`area`, required, and `agencyId`), `GET /api/agents/:id` |
| Agent | `/api/agent` | AGENT | `GET /profile`, `PUT /profile`, `POST /my-properties`, `GET /my-properties`, `DELETE /my-properties/:trackedId`, `GET /my-properties/:trackedId/analytics` (`period`: `3m`, `6m` or `1y`; default `6m`) |
| Admin | `/api/admin` | ADMIN | `POST /agents`, `GET /agents/:id`, `PUT /agents/:id`, `DELETE /agents/:id`, `GET /agencies`, `GET /accounts`, `PUT /accounts/:id`, `DELETE /accounts/:id` |
| Contact Us | `/api/contact` | anyone | `POST /` (`name`, `email`, `message`; at most 10 messages an hour for all visitors together) |
| Scheduled jobs | `/api/internal/jobs` | the scheduler, with the header `x-job-secret` | `POST /schedule-reminders`, `POST /sync-listings` |

The roles are `USER`, `AGENT` and `ADMIN`. The same answers are used everywhere: 400 for a request that fails validation (`{ message, errors }`), 401 when not logged in, 403 for the wrong role, 404 when something does not exist **or belongs to another user** (so ids of other users cannot be probed), 409 for a conflict (a second note on the same item, an open house that is over, one that has not started yet). Details and examples are in `openApi.yaml`.

A note comes back with the saved property or the My Open Houses entry it belongs to, as `note` (`{ noteId, content, updatedAt }`, or `null`).

## Main user journeys

1. **Sign up and log in.** `POST /api/auth/register`, then `POST /api/auth/login`; the token comes back as a cookie. Agents are created by an admin.
2. **Find open houses.** `POST /api/properties/search` with a place, a radius and optional filters, then `GET /api/properties/:externalId` for one listing and its open houses. The listing agent in the answer carries `agentId`: the id of the agent of this platform whose published profile has the same public contact e-mail (the e-mail of the profile, never the login), or `null`. The public profile is then at `GET /api/agents/:id`.
3. **Save a property.** `POST /api/saved-properties`; the list shows each one as `AVAILABLE`, `REMOVED` (the data source no longer has it) or `UNKNOWN` (it could not be checked).
4. **Plan a visit.** `POST /api/my-open-houses` with the property and the open house. Adding the same one twice returns the existing entry.
5. **Follow the visits.** `GET /api/my-open-houses?timeZone=<the browser's time zone>` groups them into today, upcoming, attended and expired. Once an open house has started the user confirms attendance with `PATCH /:myOpenHouseId/attended`, or removes the entry with `DELETE`.
6. **Keep a note.** `POST /api/notes` on a saved property or on an entry in My Open Houses (one note each), then `PUT` and `DELETE`. A note goes away with the saved property or the entry it belongs to.
7. **Get notified.** `GET /api/notifications` lists them, `PATCH /:notificationId/read` marks one as read. A `NEW_OPEN_HOUSE` notification is written to the users who saved a property when the listing is read from the data source (for example on its details page) and shows an open house that was not seen before. `OPEN_HOUSE_REMINDER` (the evening before, from 18:00) and `OPEN_HOUSE_TODAY` (the morning of, from 06:00) are written for the open houses a user added, on the user's own clock: the browser sends its time zone with `PUT /api/users/me/time-zone` (Australia/Brisbane until it does). The reminders are written by `POST /api/internal/jobs/schedule-reminders`, which a scheduler calls every hour with the header `x-job-secret` (see `JOB_SECRET`).
8. **Find an agent.** Anyone can call `GET /api/agencies?area=` and `GET /api/agents?area=` (optionally with `agencyId`) for the Find Agents page; the `area` is required and is a suburb or a four-digit postcode. `GET /api/agents/:id` gives one public profile. Only published profiles of active agents are listed.
9. **Work as an agent.** `GET` and `PUT /api/agent/profile` edit the agent's own profile. `POST /api/agent/my-properties` tracks a property; `GET /api/agent/my-properties/:trackedId/analytics?period=` gives numbers only (how many users saved it or added one of its open houses, and a trend), never a user, a note or personal information.
10. **Admin.** The first admin comes from `npm run seed:admin`. An admin creates agent accounts with `POST /api/admin/agents`, reads, changes and deletes them with `/api/admin/agents/:id`, and lists, changes and deletes any account with `/api/admin/accounts`. A deleted account is only marked as deleted: it cannot log in and gets no reminders.

## Database migrations

The schema changes are Prisma migrations in `prisma/migrations`. Locally the backend reads `env/local.env` (start it with `npm run dev`). The hosted database is TiDB Cloud.

### Locally

- Create and apply a migration with `npx prisma migrate dev --name <what_changed>`, then `npx prisma generate`.
- Read the generated `migration.sql` before committing it. A migration that drops or renames something needs a plan of its own.
- Edit `prisma/schema.prisma` by hand. Do not run `npx prisma format`: the file is not in Prisma's own style, so it would realign unrelated models and make the diff and merge conflicts bigger. Use `npx prisma generate` to check that the schema is valid.

### The hosted database

Apply a migration to TiDB from a **new terminal tab**, and close the tab when it is done. Never run `migrate dev` in a tab that has the hosted variables loaded.

```bash
set -a
source <your-cloud-env-file>   # a file outside the repository that sets DATABASE_URL
set +a
npx prisma migrate status      # read the "Datasource" line: the host must be the TiDB one
npx prisma migrate deploy
npx prisma migrate status      # "Database schema is up to date!"
```

- `set -a` matters. With a plain `source` the variables are set in the shell but not exported, so Prisma does not see them, falls back to `env/local.env` and migrates the **local** database while still reporting success. The host in the `Datasource` line is the only thing that tells the two apart, so check it before `deploy`.
- Apply a migration before the deploy of the code that needs it. A migration that only adds nullable columns, indexes and foreign keys is safe to apply first: the running code does not read them.
- After adding a foreign key with `ON DELETE CASCADE`, check on the hosted database that the cascade really happens. A foreign key that was created is not necessarily one that is enforced (it depends on the TiDB version).

## Tests and checks

There is no `lint` script. Before a pull request:

    npm test
    npx tsc --noEmit
    npx --yes @redocly/cli lint openApi.yaml
    npm run test:integration

The tests are in `src/__tests__` (Jest with `@swc/jest`). That transform does not hoist `jest.mock`, so the tests of services, controllers and repositories register their fakes with `jest.doMock` in `beforeAll` and load the module under test afterwards with a dynamic `import()`.

`npm run test:integration` runs the real application against a real MySQL database (`src/__integration__`). It empties every table before each test, so it only accepts a database on this computer whose name ends with `_test`: `TEST_DATABASE_URL`, or the `DATABASE_URL` of `env/local.env` with `_test` added to the database name (`openhouse` becomes `openhouse_test`). Create that database once (an empty one is enough); the command brings its tables up to date with the migrations.

GitHub Actions runs the type check, `npm test` and the integration tests (against a MySQL service) on every pull request to `develop` or `main`.

A new test is worth little until it has been seen to fail: change the code it protects on purpose, check that the test fails, then put the code back.

## Hosted environment

The hosted copy runs on Render with a TiDB Cloud database and is deployed automatically when something is merged into `main`. A migration that the new code needs must be applied to the hosted database before the merge (see "Database migrations").

Two GitHub Actions workflows call the scheduled jobs: `.github/workflows/schedule-reminders.yml` (every hour, `POST /api/internal/jobs/schedule-reminders`) and `.github/workflows/sync-listings.yml` (every 6 hours, `POST /api/internal/jobs/sync-listings`). Both need the repository secrets `JOB_BASE_URL` (the address of the hosted API) and `JOB_SECRET` (the same value as `JOB_SECRET` on the host). The host may be asleep, so the first call can take a minute. A workflow can also be started by hand from the Actions tab. The host may sit behind a service that sometimes asks the workflow to prove it is a person (answers `429`, then a page titled "Just a moment..."): such a run fails and the next one usually works. Set `REMINDERS_IN_PROCESS=true` on the host so the reminders do not depend on it. A server that is asleep writes nothing, so the workflow still has a use: its call wakes the server up.
