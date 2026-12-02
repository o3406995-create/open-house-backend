import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import type { AdminAgentRecord } from "../repositories/adminAgent.repository.js"

// Prisma is replaced with a fake, so these tests check what is asked of the database, in which order, and what is done with
// the answers. Every step of the transaction writes its name to a list, so that the order can be checked. The repository
// is loaded AFTER the fake is registered (see savedProperty.service.test.ts for why).
type Call = (args: unknown) => Promise<unknown>

const fake = () => jest.fn<Call>()
type Fake = ReturnType<typeof fake>

const mockFindFirst = fake()
const mockProfileFindFirst = fake()
const mockProfileUpdate = fake()
const mockProfileFindUniqueOrThrow = fake()
const mockUserFindUnique = fake()
const mockUserUpdate = fake()
const mockAgencyFindUnique = fake()
const mockAgencyFindMany = fake()
const mockAgencyCreate = fake()
const mockAreaDeleteMany = fake()
const mockAreaCreate = fake()
const mockTransaction = jest.fn<(run: (client: unknown) => Promise<unknown>, options: unknown) => Promise<unknown>>()

const ALL_FAKES = [
  mockFindFirst,
  mockProfileFindFirst,
  mockProfileUpdate,
  mockProfileFindUniqueOrThrow,
  mockUserFindUnique,
  mockUserUpdate,
  mockAgencyFindUnique,
  mockAgencyFindMany,
  mockAgencyCreate,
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
    findFirst: step("profile.findFirst", mockProfileFindFirst),
    update: step("profile.update", mockProfileUpdate),
    findUniqueOrThrow: step("profile.findUniqueOrThrow", mockProfileFindUniqueOrThrow),
  },
  user: {
    findUnique: step("user.findUnique", mockUserFindUnique),
    update: step("user.update", mockUserUpdate),
  },
  agency: {
    findUnique: step("agency.findUnique", mockAgencyFindUnique),
    findMany: step("agency.findMany", mockAgencyFindMany),
    create: step("agency.create", mockAgencyCreate),
  },
  agentServiceArea: {
    deleteMany: step("area.deleteMany", mockAreaDeleteMany),
    create: step("area.create", mockAreaCreate),
  },
}

let adminAgentRepository: typeof import("../repositories/adminAgent.repository.js").adminAgentRepository

beforeAll(async () => {
  jest.doMock("../lib/prisma.js", () => ({
    prisma: {
      agentProfile: { findFirst: (args: unknown) => mockFindFirst(args) },
      $transaction: (run: (client: unknown) => Promise<unknown>, options: unknown) => mockTransaction(run, options),
    },
  }))

  const loaded = await import("../repositories/adminAgent.repository.js")
  adminAgentRepository = loaded.adminAgentRepository
})

const AFTER = { agent_id: 5, marker: "read at the end" }

const COLUMNS = [
  "agency",
  "agent_id",
  "bio",
  "contact_email",
  "created_at",
  "license_number",
  "profile_image",
  "published",
  "serviceAreas",
  "updated_at",
  "user",
  "website",
]

const NEW_AGENCY = { name: "Riverside Realty", suburb: "West End", state: "QLD", postcode: "4101" }

beforeEach(() => {
  calls.length = 0
  for (const target of ALL_FAKES) target.mockReset()
  mockTransaction.mockReset()

  mockTransaction.mockImplementation((run) => run(client))
  mockFindFirst.mockResolvedValue(null)
  mockProfileFindFirst.mockResolvedValue({ agent_id: 5, user_id: 12, agency_id: 3 })
  mockProfileUpdate.mockResolvedValue({})
  mockProfileFindUniqueOrThrow.mockResolvedValue(AFTER)
  mockUserFindUnique.mockResolvedValue(null)
  mockUserUpdate.mockResolvedValue({})
  mockAgencyFindUnique.mockResolvedValue({ agency_id: 9 })
  mockAgencyFindMany.mockResolvedValue([])
  mockAgencyCreate.mockResolvedValue({ agency_id: 11 })
  mockAreaDeleteMany.mockResolvedValue({ count: 0 })
  mockAreaCreate.mockResolvedValue({})
})

const first = (target: Fake, index = 0) => target.mock.calls[index]?.[0] as Record<string, unknown>
const userData = () => first(mockUserUpdate).data as Record<string, unknown>
const profileData = () => first(mockProfileUpdate).data as Record<string, unknown>
const run = (extra: Partial<AdminAgentRecord> = {}) =>
  adminAgentRepository.update(5, { agency: { kind: "keep" }, ...extra })

const asked = async () => {
  await adminAgentRepository.findById(5)
  return mockFindFirst.mock.calls[0]?.[0] as { where: unknown; select: Record<string, unknown> }
}

describe("adminAgentRepository.findById", () => {
  it("asks for the agent with this id, whose account is an agent and is not deleted", async () => {
    expect((await asked()).where).toEqual({ agent_id: 5, user: { role: "AGENT", is_deleted: false } })
  })

  it("does not ask for the status of the account: a disabled agent is found too", async () => {
    expect(JSON.stringify((await asked()).where)).not.toContain("status")
  })

  it("reads these columns of the profile", async () => {
    expect(Object.keys((await asked()).select).sort()).toEqual(COLUMNS)
  })

  it("reads the id, the name, the e-mail, the phone and the status of the account, and nothing else of it: no password", async () => {
    expect((await asked()).select.user).toEqual({
      select: { user_id: true, name: true, email: true, phone: true, status: true },
    })
  })

  it("reads the areas in the order that they were added, and nothing but the text", async () => {
    expect((await asked()).select.serviceAreas).toEqual({ select: { area: true }, orderBy: { area_id: "asc" } })
  })

  it("answers what the database answers, and null when there is none", async () => {
    await expect(adminAgentRepository.findById(5)).resolves.toBeNull()

    const row = { agent_id: 5 }
    mockFindFirst.mockResolvedValue(row)

    await expect(adminAgentRepository.findById(5)).resolves.toEqual(row)
  })
})

describe("adminAgentRepository.update: before anything is written", () => {
  it("runs in one transaction that has more time than the default", async () => {
    await run({ name: "Blair" })

    expect(mockTransaction).toHaveBeenCalledTimes(1)
    expect(mockTransaction.mock.calls[0]?.[1]).toEqual({ maxWait: 5000, timeout: 15000 })
  })

  it("answers not_found and writes nothing when there is no such agent", async () => {
    mockProfileFindFirst.mockResolvedValue(null)

    await expect(run({ name: "Blair" })).resolves.toEqual({ kind: "not_found" })
    expect(first(mockProfileFindFirst).where).toEqual({ agent_id: 5, user: { role: "AGENT", is_deleted: false } })
    expect(calls).toEqual(["profile.findFirst"])
  })

  it("answers email_taken and writes nothing when the e-mail belongs to another account", async () => {
    mockUserFindUnique.mockResolvedValue({ user_id: 99 })

    await expect(run({ email: "taken@example.com", name: "Blair" })).resolves.toEqual({ kind: "email_taken" })
    expect(first(mockUserFindUnique).where).toEqual({ email: "taken@example.com" })
    expect(calls).toEqual(["profile.findFirst", "user.findUnique"])
  })

  it("does not call the e-mail taken when it is the e-mail of the same account", async () => {
    mockUserFindUnique.mockResolvedValue({ user_id: 12 })

    const result = await run({ email: "login@example.com" })

    expect(result.kind).toBe("updated")
    expect(userData()).toEqual({ email: "login@example.com" })
  })

  it("does not look at the e-mails when none is given", async () => {
    await run({ name: "Blair" })

    expect(mockUserFindUnique).not.toHaveBeenCalled()
  })

  it("answers agency_not_found and writes nothing when the agency that was asked for does not exist", async () => {
    mockAgencyFindUnique.mockResolvedValue(null)

    await expect(run({ agency: { kind: "existing", agencyId: 99 }, name: "Blair" })).resolves.toEqual({
      kind: "agency_not_found",
    })
    expect(calls).toEqual(["profile.findFirst", "agency.findUnique"])
  })
})

describe("adminAgentRepository.update: what is written", () => {
  it("writes only the fields that are given: the account and nothing of the profile", async () => {
    await run({ name: "Blair", status: "DISABLED" })

    expect(first(mockUserUpdate).where).toEqual({ user_id: 12 })
    expect(userData()).toEqual({ name: "Blair", status: "DISABLED" })
    expect(mockProfileUpdate).not.toHaveBeenCalled()
  })

  it("writes only the fields that are given: the profile and nothing of the account", async () => {
    await run({ bio: "Hello", published: false })

    expect(first(mockProfileUpdate).where).toEqual({ agent_id: 5 })
    expect(profileData()).toEqual({ bio: "Hello", published: false })
    expect(mockUserUpdate).not.toHaveBeenCalled()
  })

  it("sends no statement at all when there is nothing to write", async () => {
    await run()

    expect(calls).toEqual(["profile.findFirst", "profile.findUniqueOrThrow"])
  })

  it("writes null, false and an empty text: they are values", async () => {
    await run({ phone: null, bio: null, published: false, license_number: "X" })

    expect(userData()).toEqual({ phone: null })
    expect(profileData()).toEqual({ bio: null, published: false, license_number: "X" })
  })

  it("writes the license number, the contact e-mail, the picture and the website of the profile", async () => {
    await run({
      license_number: "LIC-2",
      contact_email: "c@example.com",
      profile_image: "https://example.com/a.jpg",
      website: "https://agent.example.com",
    })

    expect(profileData()).toEqual({
      license_number: "LIC-2",
      contact_email: "c@example.com",
      profile_image: "https://example.com/a.jpg",
      website: "https://agent.example.com",
    })
  })

  it("never writes the password or the role", async () => {
    await run({ name: "Blair", email: "blair@example.com", status: "ACTIVE", bio: "x" })

    expect(Object.keys(userData()).sort()).toEqual(["email", "name", "status"])
    expect(JSON.stringify([userData(), profileData()])).not.toMatch(/password|role/)
  })
})

describe("adminAgentRepository.update: the agency", () => {
  it("leaves the agency alone when it is told to keep it", async () => {
    await run({ bio: "Hello" })

    expect(calls.filter((name) => name.startsWith("agency."))).toEqual([])
    expect(Object.keys(profileData())).not.toContain("agency_id")
  })

  it("moves the profile to an agency that exists", async () => {
    await run({ agency: { kind: "existing", agencyId: 9 } })

    expect(first(mockAgencyFindUnique).where).toEqual({ agency_id: 9 })
    expect(profileData()).toEqual({ agency_id: 9 })
  })

  it("uses the agency that has the same name in the same postcode, whatever the capitals and the spacing", async () => {
    mockAgencyFindMany.mockResolvedValue([{ agency_id: 21, name: "  riverside   REALTY " }])

    await run({ agency: { kind: "new", agency: NEW_AGENCY } })

    expect(first(mockAgencyFindMany).where).toEqual({ postcode: "4101" })
    expect(mockAgencyCreate).not.toHaveBeenCalled()
    expect(profileData()).toEqual({ agency_id: 21 })
  })

  it("makes a new agency when there is none like it, and moves the profile to it", async () => {
    await run({ agency: { kind: "new", agency: NEW_AGENCY } })

    expect(first(mockAgencyCreate).data).toMatchObject({ name: "Riverside Realty", address: null, postcode: "4101" })
    expect(profileData()).toEqual({ agency_id: 11 })
  })
})

describe("adminAgentRepository.update: the areas", () => {
  it("removes the old areas and writes the new ones one after the other, in the order of the list", async () => {
    await run({ serviceAreas: ["Toowong", "4101", "West End"] })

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

  it("leaves the areas alone when no list is given", async () => {
    await run({ name: "Blair" })

    expect(mockAreaDeleteMany).not.toHaveBeenCalled()
    expect(mockAreaCreate).not.toHaveBeenCalled()
  })
})

describe("adminAgentRepository.update: the order and the answer", () => {
  it("runs the steps in this order: the look, the e-mail, the account, the profile, the old areas, the new areas, the read", async () => {
    await run({ email: "blair@example.com", name: "Blair", bio: "Hello", serviceAreas: ["Toowong", "4101"] })

    expect(calls).toEqual([
      "profile.findFirst",
      "user.findUnique",
      "user.update",
      "profile.update",
      "area.deleteMany",
      "area.create",
      "area.create",
      "profile.findUniqueOrThrow",
    ])
  })

  it("answers updated with the agent as it is read at the end, with these columns", async () => {
    await expect(run({ name: "Blair" })).resolves.toEqual({ kind: "updated", row: AFTER })

    expect(first(mockProfileFindUniqueOrThrow).where).toEqual({ agent_id: 5 })
    expect(Object.keys(first(mockProfileFindUniqueOrThrow).select as object).sort()).toEqual(COLUMNS)
  })

  it("passes an error of a step on", async () => {
    mockAreaCreate.mockRejectedValue(new Error("boom"))

    await expect(run({ serviceAreas: ["Toowong"] })).rejects.toThrow("boom")
  })
})

describe("adminAgentRepository.findUserId", () => {
  it("asks for the agent with this id whose account is an agent and is not deleted, and reads only the id of the account", async () => {
    await adminAgentRepository.findUserId(5)

    const args = mockFindFirst.mock.calls[0]?.[0] as { where: unknown; select: unknown }

    expect(args.where).toEqual({ agent_id: 5, user: { role: "AGENT", is_deleted: false } })
    expect(args.select).toEqual({ user_id: true })
  })

  it("does not ask for the status: a disabled agent can be deleted too", async () => {
    await adminAgentRepository.findUserId(5)

    expect(JSON.stringify(mockFindFirst.mock.calls[0]?.[0])).not.toContain("status")
  })

  it("answers the id of the account", async () => {
    mockFindFirst.mockResolvedValue({ user_id: 12 })

    await expect(adminAgentRepository.findUserId(5)).resolves.toBe(12)
  })

  it("answers null when there is no such agent", async () => {
    await expect(adminAgentRepository.findUserId(5)).resolves.toBeNull()
  })

  it("passes an error of the database on", async () => {
    mockFindFirst.mockRejectedValue(new Error("database is down"))

    await expect(adminAgentRepository.findUserId(5)).rejects.toThrow("database is down")
  })
})
