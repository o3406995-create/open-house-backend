import { describe, it, expect, jest, beforeAll, beforeEach } from "@jest/globals"
import { AGENT_ERROR_NO_PROFILE } from "../constants/agentProperty.js"
import { ADMIN_ERROR_AGENCY_NOT_FOUND } from "../constants/admin.js"
import { AGENT_PROFILE_ERROR_CONFLICT } from "../constants/agentProfile.js"
import type { UpdateAgentProfileInput } from "../validators/agentProfile.validator.js"

// The repository is replaced with a fake, so these tests never touch the database. The mapper is the real one: what
// leaves the service is what is checked. Whether an error is "the same value twice" is decided by a helper; its fake
// says yes for an error that carries a marker, so that what is tested is what the service does with the answer. The
// service is loaded AFTER the fakes are registered (see savedProperty.service.test.ts for why).
const mockFindByUserId = jest.fn<(userId: number) => Promise<unknown>>()
const mockUpdate = jest.fn<(userId: number, record: unknown) => Promise<unknown>>()

let agentProfileEditService: typeof import("../services/agentProfileEdit.service.js").agentProfileEditService

beforeAll(async () => {
  jest.doMock("../repositories/agentProfileEdit.repository.js", () => ({
    agentProfileEditRepository: {
      findByUserId: (userId: number) => mockFindByUserId(userId),
      update: (userId: number, record: unknown) => mockUpdate(userId, record),
    },
  }))
  jest.doMock("../helper/prismaErrors.js", () => ({
    isUniqueConstraintError: (err: unknown) => (err as { unique?: boolean } | null)?.unique === true,
    isTransactionConflictError: (err: unknown) => (err as { aborted?: boolean } | null)?.aborted === true,
  }))

  const loaded = await import("../services/agentProfileEdit.service.js")
  agentProfileEditService = loaded.agentProfileEditService
})

const ROW = {
  agent_id: 5,
  bio: null,
  profile_image: null,
  website: null,
  license_number: "LIC-12345",
  contact_email: null,
  published: true,
  user: { name: "Alex Agent", email: "login@example.com", phone: null },
  serviceAreas: [{ area: "Toowong" }],
  agency: {
    agency_id: 3,
    name: "Riverside Realty",
    address: null,
    suburb: "West End",
    state: "QLD",
    postcode: "4101",
    phone: null,
    email: null,
    website: null,
  },
}

const INPUT: UpdateAgentProfileInput = {
  name: "Alex Agent",
  phone: "0400 000 000",
  contactEmail: "contact@example.com",
  bio: "Hello",
  profileImage: "https://example.com/a.jpg",
  website: "https://agent.example.com",
  serviceAreas: ["Toowong", "4101"],
  published: true,
}

const NEW_AGENCY = { name: "Riverside Realty", suburb: "West End", state: "QLD", postcode: "4101" }

beforeEach(() => {
  mockFindByUserId.mockReset()
  mockUpdate.mockReset()
  mockFindByUserId.mockResolvedValue(ROW)
  mockUpdate.mockResolvedValue({ found: true, agencyFound: true, row: ROW })
})

describe("agentProfileEditService.get", () => {
  it("asks for the profile of this account", async () => {
    await agentProfileEditService.get(7)

    expect(mockFindByUserId).toHaveBeenCalledTimes(1)
    expect(mockFindByUserId).toHaveBeenCalledWith(7)
  })

  it("answers the profile under profile, with the fields of the answer and not the columns of the database", async () => {
    const result = await agentProfileEditService.get(7)

    expect(result).toMatchObject({ profile: { agentId: 5, name: "Alex Agent", email: "login@example.com" } })
    expect(Object.keys(result)).toEqual(["profile"])
    expect(Object.keys(result.profile)).not.toContain("agent_id")
    expect(Object.keys(result.profile)).not.toContain("user")
  })

  it("answers 409 when the account has no profile yet", async () => {
    mockFindByUserId.mockResolvedValue(null)

    await expect(agentProfileEditService.get(7)).rejects.toMatchObject({
      statusCode: 409,
      message: AGENT_ERROR_NO_PROFILE,
    })
  })

  it("passes an error of the repository on", async () => {
    mockFindByUserId.mockRejectedValue(new Error("database is down"))

    await expect(agentProfileEditService.get(7)).rejects.toThrow("database is down")
  })
})

describe("agentProfileEditService.update", () => {
  it("hands the account and the record to the repository, under the names of the columns, keeping the agency when none is given", async () => {
    await agentProfileEditService.update(7, INPUT)

    expect(mockUpdate).toHaveBeenCalledTimes(1)
    expect(mockUpdate).toHaveBeenCalledWith(7, {
      name: "Alex Agent",
      phone: "0400 000 000",
      contact_email: "contact@example.com",
      bio: "Hello",
      profile_image: "https://example.com/a.jpg",
      website: "https://agent.example.com",
      published: true,
      serviceAreas: ["Toowong", "4101"],
      agency: { kind: "keep" },
    })
  })

  it("asks for a move to an agency that exists when an id is given", async () => {
    await agentProfileEditService.update(7, { ...INPUT, agencyId: 9 })

    expect(mockUpdate.mock.calls[0]?.[1]).toMatchObject({ agency: { kind: "existing", agencyId: 9 } })
  })

  it("asks for a new agency when one is given", async () => {
    await agentProfileEditService.update(7, { ...INPUT, agency: NEW_AGENCY })

    expect(mockUpdate.mock.calls[0]?.[1]).toMatchObject({ agency: { kind: "new", agency: NEW_AGENCY } })
  })

  it("answers the profile under profile, as it is after the change", async () => {
    const result = await agentProfileEditService.update(7, INPUT)

    expect(result).toMatchObject({ profile: { agentId: 5, email: "login@example.com", published: true } })
    expect(Object.keys(result)).toEqual(["profile"])
  })

  it("answers 409 when the account has no profile yet", async () => {
    mockUpdate.mockResolvedValue({ found: false })

    await expect(agentProfileEditService.update(7, INPUT)).rejects.toMatchObject({
      statusCode: 409,
      message: AGENT_ERROR_NO_PROFILE,
    })
  })

  it("answers 404 when the agency that was asked for does not exist", async () => {
    mockUpdate.mockResolvedValue({ found: true, agencyFound: false })

    await expect(agentProfileEditService.update(7, { ...INPUT, agencyId: 99 })).rejects.toMatchObject({
      statusCode: 404,
      message: ADMIN_ERROR_AGENCY_NOT_FOUND,
    })
  })

  it("answers 409 to try again when the profile was changed at the same moment", async () => {
    mockUpdate.mockRejectedValue(Object.assign(new Error("duplicate"), { unique: true }))

    await expect(agentProfileEditService.update(7, INPUT)).rejects.toMatchObject({
      statusCode: 409,
      message: AGENT_PROFILE_ERROR_CONFLICT,
    })
  })

  it("answers the same 409 when the database aborted one of two transactions at the same moment", async () => {
    mockUpdate.mockRejectedValue(Object.assign(new Error("write conflict"), { aborted: true }))

    await expect(agentProfileEditService.update(7, INPUT)).rejects.toMatchObject({
      statusCode: 409,
      message: AGENT_PROFILE_ERROR_CONFLICT,
    })
  })

  it("passes any other error on as it is", async () => {
    mockUpdate.mockRejectedValue(new Error("database is down"))

    await expect(agentProfileEditService.update(7, INPUT)).rejects.toThrow("database is down")
  })
})
