import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { ProfileRecord } from "../repositories/agentProfileEdit.repository.js"

// Prisma is replaced with a fake, so these tests check what is asked of the database, in which order, and what is
// done with the answers. Every step of the transaction writes its name to a list, so that the order can be checked.
// The repository is loaded AFTER the fake is registered (see savedProperty.service.test.ts for why).
type Call = (args: unknown) => Promise<unknown>

const fake = () => jest.fn<Call>()
type Fake = ReturnType<typeof fake>

const mockFindUnique = fake()
const mockProfileFindUnique = fake()
const mockProfileUpdate = fake()
const mockProfileFindUniqueOrThrow = fake()
const mockAgencyFindUnique = fake()
const mockAgencyFindMany = fake()
const mockAgencyCreate = fake()
const mockUserUpdate = fake()
const mockAreaDeleteMany = fake()
const mockAreaCreate = fake()
const mockTransaction = jest.fn<(run: (client: unknown) => Promise<unknown>, options: unknown) => Promise<unknown>>()

const ALL_FAKES = [
  mockFindUnique,
  mockProfileFindUnique,
  mockProfileUpdate,
  mockProfileFindUniqueOrThrow,
  mockAgencyFindUnique,
  mockAgencyFindMany,
  mockAgencyCreate,
  mockUserUpdate,
  mockAreaDeleteMany,
  mockAreaCreate,
]

const calls: string[] = []
const step = (name: string, target: Fake) => (args: unknown) => {
  calls.push(name)
  return target(args)
}

const client = {
  agentProfile: {
    findUnique: step("profile.findUnique", mockProfileFindUnique),
    update: step("profile.update", mockProfileUpdate),
    findUniqueOrThrow: step("profile.findUniqueOrThrow", mockProfileFindUniqueOrThrow),
  },
  agency: {
    findUnique: step("agency.findUnique", mockAgencyFindUnique),
    findMany: step("agency.findMany", mockAgencyFindMany),
    create: step("agency.create", mockAgencyCreate),
  },
  user: { update: step("user.update", mockUserUpdate) },
  agentServiceArea: {
    deleteMany: step("area.deleteMany", mockAreaDeleteMany),
    create: step("area.create", mockAreaCreate),
  },
}

let agentProfileEditRepository: typeof import("../repositories/agentProfileEdit.repository.js").agentProfileEditRepository

beforeAll(async () => {
  jest.doMock("../lib/prisma.js", () => ({
    prisma: {
      agentProfile: { findUnique: (args: unknown) => mockFindUnique(args) },
      $transaction: (run: (client: unknown) => Promise<unknown>, options: unknown) => mockTransaction(run, options),
    },
  }))

  const loaded = await import("../repositories/agentProfileEdit.repository.js")
  agentProfileEditRepository = loaded.agentProfileEditRepository
})

const AFTER = { agent_id: 5, marker: "read at the end" }

const COLUMNS = [
  "agency",
  "agent_id",
  "bio",
  "contact_email",
  "license_number",
  "profile_image",
  "published",
  "serviceAreas",
  "user",
  "website",
]

const NEW_AGENCY = { name: "Riverside Realty", suburb: "West End", state: "QLD", postcode: "4101" }

const RECORD: ProfileRecord = {
  name: "Alex Agent",
  phone: "0400 000 000",
  contact_email: "contact@example.com",
  bio: "Hello",
  profile_image: "https://example.com/a.jpg",
  website: "https://agent.example.com",
  published: true,
  serviceAreas: ["Toowong", "4101", "West End"],
  agency: { kind: "keep" },
}

beforeEach(() => {
  calls.length = 0
  for (const target of ALL_FAKES) target.mockReset()
  mockTransaction.mockReset()

  mockTransaction.mockImplementation((run) => run(client))
  mockFindUnique.mockResolvedValue(null)
  mockProfileFindUnique.mockResolvedValue({ agent_id: 5, agency_id: 3 })
  mockProfileUpdate.mockResolvedValue({})
  mockProfileFindUniqueOrThrow.mockResolvedValue(AFTER)
  mockAgencyFindUnique.mockResolvedValue({ agency_id: 9 })
  mockAgencyFindMany.mockResolvedValue([])
  mockAgencyCreate.mockResolvedValue({ agency_id: 11 })
  mockUserUpdate.mockResolvedValue({})
  mockAreaDeleteMany.mockResolvedValue({ count: 0 })
  mockAreaCreate.mockResolvedValue({})
})

const first = (target: Fake, index = 0) => target.mock.calls[index]?.[0] as Record<string, unknown>
const profileData = () => first(mockProfileUpdate).data as Record<string, unknown>
const run = (extra: Partial<ProfileRecord> = {}) => agentProfileEditRepository.update(7, { ...RECORD, ...extra })

const asked = async () => {
  await agentProfileEditRepository.findByUserId(7)
  return mockFindUnique.mock.calls[0]?.[0] as { where: unknown; select: Record<string, unknown> }
}

describe("agentProfileEditRepository.findByUserId", () => {
  it("asks for the profile of this account", async () => {
    expect((await asked()).where).toEqual({ user_id: 7 })
  })

  it("reads these columns of the profile", async () => {
    expect(Object.keys((await asked()).select).sort()).toEqual(COLUMNS)
  })

  it("reads the name, the e-mail and the phone of the account and nothing else of it: no password, no status, no role", async () => {
    expect((await asked()).select.user).toEqual({ select: { name: true, email: true, phone: true } })
  })

  it("reads the service areas in the order that they were added, and nothing but the text", async () => {
    expect((await asked()).select.serviceAreas).toEqual({ select: { area: true }, orderBy: { area_id: "asc" } })
  })

  it("reads these columns of the agency", async () => {
    expect((await asked()).select.agency).toEqual({
      select: {
        agency_id: true,
        name: true,
        address: true,
        suburb: true,
        state: true,
        postcode: true,
        phone: true,
        email: true,
        website: true,
      },
    })
  })

  it("answers what the database answers", async () => {
    const row = { agent_id: 5 }
    mockFindUnique.mockResolvedValue(row)

    await expect(agentProfileEditRepository.findByUserId(7)).resolves.toEqual(row)
  })

  it("answers null when the account has no profile", async () => {
    await expect(agentProfileEditRepository.findByUserId(7)).resolves.toBeNull()
  })
})

describe("agentProfileEditRepository.update", () => {
  it("runs in one transaction that has more time than the default", async () => {
    await run()

    expect(mockTransaction).toHaveBeenCalledTimes(1)
    expect(mockTransaction.mock.calls[0]?.[1]).toEqual({ maxWait: 5000, timeout: 15000 })
  })

  it("answers found = false and writes nothing when the account has no profile", async () => {
    mockProfileFindUnique.mockResolvedValue(null)

    await expect(run()).resolves.toEqual({ found: false })
    expect(first(mockProfileFindUnique).where).toEqual({ user_id: 7 })
    expect(calls).toEqual(["profile.findUnique"])
  })

  it("leaves the agency alone when it is told to keep it", async () => {
    await run({ agency: { kind: "keep" } })

    expect(calls.filter((name) => name.startsWith("agency."))).toEqual([])
    expect(profileData().agency_id).toBe(3)
  })

  it("moves the profile to an agency that exists", async () => {
    await run({ agency: { kind: "existing", agencyId: 9 } })

    expect(first(mockAgencyFindUnique).where).toEqual({ agency_id: 9 })
    expect(profileData().agency_id).toBe(9)
  })

  it("answers agencyFound = false and writes nothing when that agency does not exist", async () => {
    mockAgencyFindUnique.mockResolvedValue(null)

    await expect(run({ agency: { kind: "existing", agencyId: 99 } })).resolves.toEqual({
      found: true,
      agencyFound: false,
    })
    expect(calls).toEqual(["profile.findUnique", "agency.findUnique"])
  })

  it("uses the agency that has the same name in the same postcode, whatever the capitals and the spacing", async () => {
    mockAgencyFindMany.mockResolvedValue([{ agency_id: 21, name: "  riverside   REALTY " }])

    await run({ agency: { kind: "new", agency: NEW_AGENCY } })

    expect(first(mockAgencyFindMany).where).toEqual({ postcode: "4101" })
    expect(mockAgencyCreate).not.toHaveBeenCalled()
    expect(profileData().agency_id).toBe(21)
  })

  it("makes a new agency when there is none like it, with null for what was not given", async () => {
    mockAgencyFindMany.mockResolvedValue([{ agency_id: 21, name: "Another Realty" }])

    await run({ agency: { kind: "new", agency: NEW_AGENCY } })

    expect(first(mockAgencyCreate).data).toEqual({
      name: "Riverside Realty",
      address: null,
      suburb: "West End",
      state: "QLD",
      postcode: "4101",
      phone: null,
      email: null,
      website: null,
    })
    expect(profileData().agency_id).toBe(11)
  })

  it("keeps the address, the phone, the e-mail and the website of a new agency", async () => {
    await run({
      agency: {
        kind: "new",
        agency: {
          ...NEW_AGENCY,
          address: "1 River Road",
          phone: "07 3000 0000",
          email: "hello@riverside.example.com",
          website: "https://riverside.example.com",
        },
      },
    })

    expect(first(mockAgencyCreate).data).toMatchObject({
      address: "1 River Road",
      phone: "07 3000 0000",
      email: "hello@riverside.example.com",
      website: "https://riverside.example.com",
    })
  })

  it("changes the name and the phone of the account and nothing else of it", async () => {
    await run()

    expect(first(mockUserUpdate)).toEqual({
      where: { user_id: 7 },
      data: { name: "Alex Agent", phone: "0400 000 000" },
    })
  })

  it("writes these columns of the profile, and not the license number", async () => {
    await run()

    expect(first(mockProfileUpdate).where).toEqual({ agent_id: 5 })
    expect(profileData()).toEqual({
      agency_id: 3,
      bio: "Hello",
      profile_image: "https://example.com/a.jpg",
      website: "https://agent.example.com",
      contact_email: "contact@example.com",
      published: true,
    })
  })

  it("writes published = false as false", async () => {
    await run({ published: false })

    expect(profileData().published).toBe(false)
  })

  it("writes what is empty as null, so that it empties the column", async () => {
    await run({ phone: null, contact_email: null, bio: null, profile_image: null, website: null })

    expect(profileData()).toMatchObject({ bio: null, profile_image: null, website: null, contact_email: null })
    expect((first(mockUserUpdate).data as { phone: unknown }).phone).toBeNull()
  })

  it("removes the old areas of the profile and writes the new ones one after the other, in the order of the list", async () => {
    await run()

    expect(first(mockAreaDeleteMany)).toEqual({ where: { agent_id: 5 } })
    expect(mockAreaCreate.mock.calls.map((call) => call[0])).toEqual([
      { data: { agent_id: 5, area: "Toowong" } },
      { data: { agent_id: 5, area: "4101" } },
      { data: { agent_id: 5, area: "West End" } },
    ])
  })

  it("removes the old areas and writes none when the list is empty", async () => {
    await run({ serviceAreas: [] })

    expect(mockAreaDeleteMany).toHaveBeenCalledTimes(1)
    expect(mockAreaCreate).not.toHaveBeenCalled()
  })

  it("runs the steps in this order: the account, the profile, the old areas, the new areas, and the read", async () => {
    await run()

    expect(calls).toEqual([
      "profile.findUnique",
      "user.update",
      "profile.update",
      "area.deleteMany",
      "area.create",
      "area.create",
      "area.create",
      "profile.findUniqueOrThrow",
    ])
  })

  it("answers the profile as it is read at the end, with these columns", async () => {
    await expect(run()).resolves.toEqual({ found: true, agencyFound: true, row: AFTER })

    expect(first(mockProfileFindUniqueOrThrow).where).toEqual({ agent_id: 5 })
    expect(Object.keys(first(mockProfileFindUniqueOrThrow).select as object).sort()).toEqual(COLUMNS)
  })

  it("passes an error of a step on", async () => {
    mockAreaCreate.mockRejectedValue(new Error("boom"))

    await expect(run()).rejects.toThrow("boom")
  })
})
