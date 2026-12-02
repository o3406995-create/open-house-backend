import { prisma } from "../lib/prisma.js"
import { given } from "../helper/given.js"
import { resolveAgency, type AgencyChange } from "./agencyChoice.js"
import { ACCOUNT_ROLE_AGENT, type AccountStatus } from "../constants/account.js"

// What an admin reads of an agent: the whole profile and the account behind it. The password is never read, and the areas
// come in the order that they were added (by id, so that it does not depend on the collation of the database).
const ADMIN_AGENT_SELECT = {
  agent_id: true,
  bio: true,
  profile_image: true,
  website: true,
  license_number: true,
  contact_email: true,
  published: true,
  created_at: true,
  updated_at: true,
  user: { select: { user_id: true, name: true, email: true, phone: true, status: true } },
  serviceAreas: { select: { area: true }, orderBy: { area_id: "asc" } },
  agency: {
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
  },
} as const

// An agent that exists: the account is an AGENT and it is not deleted. A disabled agent is included, because an admin can
// enable it again.
const EXISTING_AGENT = { user: { role: ACCOUNT_ROLE_AGENT, is_deleted: false } } as const

// What an admin changes: only the fields that are there. null empties a field that may be empty.
export interface AdminAgentRecord {
  name?: string | undefined
  email?: string | undefined
  phone?: string | null | undefined
  status?: AccountStatus | undefined
  license_number?: string | undefined
  contact_email?: string | null | undefined
  bio?: string | null | undefined
  profile_image?: string | null | undefined
  website?: string | null | undefined
  published?: boolean | undefined
  serviceAreas?: string[] | undefined
  agency: AgencyChange
}

// Up to 20 areas are written one after the other, so that the transaction gets more time than the default
const TRANSACTION_OPTIONS = { maxWait: 5000, timeout: 15000 }

export const adminAgentRepository = {
  // The id of the account of an agent that exists (an AGENT account that is not deleted). A disabled agent is included, so
  // that it can be deleted too.
  findUserId: async (agentId: number): Promise<number | null> => {
    const found = await prisma.agentProfile.findFirst({
      where: { agent_id: agentId, ...EXISTING_AGENT },
      select: { user_id: true },
    })

    return found ? found.user_id : null
  },

  // The agent, or null when there is none (or the account is deleted)
  findById: (agentId: number) => {
    return prisma.agentProfile.findFirst({
      where: { agent_id: agentId, ...EXISTING_AGENT },
      select: ADMIN_AGENT_SELECT,
    })
  },

  // One transaction. It looks first and writes after: the agent must exist, the e-mail must not belong to another account,
  // and the agency must exist (or be made). When any of that fails, nothing has been written. Then the account, the profile
  // and the areas are written, only what is given, and the agent is read again.
  update: (agentId: number, record: AdminAgentRecord) => {
    return prisma.$transaction(async (tx) => {
      const current = await tx.agentProfile.findFirst({
        where: { agent_id: agentId, ...EXISTING_AGENT },
        select: { agent_id: true, user_id: true, agency_id: true },
      })
      if (!current) return { kind: "not_found" as const }

      if (record.email !== undefined) {
        const owner = await tx.user.findUnique({ where: { email: record.email }, select: { user_id: true } })
        if (owner && owner.user_id !== current.user_id) return { kind: "email_taken" as const }
      }

      const agency = await resolveAgency(current.agency_id, record.agency, {
        findById: (agencyId) =>
          tx.agency.findUnique({ where: { agency_id: agencyId }, select: { agency_id: true } }),
        findByPostcode: (postcode) =>
          tx.agency.findMany({ where: { postcode }, select: { agency_id: true, name: true } }),
        create: (data) => tx.agency.create({ data, select: { agency_id: true } }),
      })
      if (!agency.found) return { kind: "agency_not_found" as const }

      const accountData = given({
        name: record.name,
        email: record.email,
        phone: record.phone,
        status: record.status,
      })
      if (Object.keys(accountData).length > 0) {
        await tx.user.update({ where: { user_id: current.user_id }, data: accountData })
      }

      const profileData = {
        ...given({
          license_number: record.license_number,
          contact_email: record.contact_email,
          bio: record.bio,
          profile_image: record.profile_image,
          website: record.website,
          published: record.published,
        }),
        ...(record.agency.kind === "keep" ? {} : { agency_id: agency.agencyId }),
      }
      if (Object.keys(profileData).length > 0) {
        await tx.agentProfile.update({ where: { agent_id: current.agent_id }, data: profileData })
      }

      if (record.serviceAreas !== undefined) {
        await tx.agentServiceArea.deleteMany({ where: { agent_id: current.agent_id } })
        for (const area of record.serviceAreas) {
          await tx.agentServiceArea.create({ data: { agent_id: current.agent_id, area } })
        }
      }

      const row = await tx.agentProfile.findUniqueOrThrow({
        where: { agent_id: current.agent_id },
        select: ADMIN_AGENT_SELECT,
      })

      return { kind: "updated" as const, row }
    }, TRANSACTION_OPTIONS)
  },
}
