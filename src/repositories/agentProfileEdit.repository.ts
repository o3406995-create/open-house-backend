import { prisma } from "../lib/prisma.js"
import { resolveAgency, type AgencyChange } from "./agencyChoice.js"

export type { AgencyChange }

// What an agent may read about their own profile. The e-mail of the account is theirs (it is the login), so it is read
// here for them to see; the public profile never reads it.
const OWN_PROFILE_SELECT = {
  agent_id: true,
  bio: true,
  profile_image: true,
  website: true,
  license_number: true,
  contact_email: true,
  published: true,
  user: { select: { name: true, email: true, phone: true } },
  // In the order that they were added: by id, so that the order does not depend on the collation of the database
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

export interface ProfileRecord {
  name: string
  phone: string | null
  contact_email: string | null
  bio: string | null
  profile_image: string | null
  website: string | null
  published: boolean
  serviceAreas: string[]
  agency: AgencyChange
}

// Up to 20 areas are written one after the other, so that the transaction gets more time than the default
const TRANSACTION_OPTIONS = { maxWait: 5000, timeout: 15000 }

export const agentProfileEditRepository = {
  // The profile of an agent account, or null when it has none
  findByUserId: (userId: number) => {
    return prisma.agentProfile.findUnique({ where: { user_id: userId }, select: OWN_PROFILE_SELECT })
  },

  // One transaction: the agency (kept, found or made), the name and the phone of the account, the profile, and the
  // areas (the old ones are removed and the new ones written in order, one after the other, so that their ids follow
  // the order of the list). When any step fails, nothing is changed. Answers the profile as it is afterwards.
  // found = false: the account has no profile. agencyFound = false: the agency that was asked for does not exist.
  update: (userId: number, record: ProfileRecord) => {
    return prisma.$transaction(async (tx) => {
      const current = await tx.agentProfile.findUnique({
        where: { user_id: userId },
        select: { agent_id: true, agency_id: true },
      })
      if (!current) return { found: false as const }

      const agency = await resolveAgency(current.agency_id, record.agency, {
        findById: (agencyId) =>
          tx.agency.findUnique({ where: { agency_id: agencyId }, select: { agency_id: true } }),
        findByPostcode: (postcode) =>
          tx.agency.findMany({ where: { postcode }, select: { agency_id: true, name: true } }),
        create: (data) => tx.agency.create({ data, select: { agency_id: true } }),
      })
      if (!agency.found) return { found: true as const, agencyFound: false as const }

      await tx.user.update({ where: { user_id: userId }, data: { name: record.name, phone: record.phone } })

      await tx.agentProfile.update({
        where: { agent_id: current.agent_id },
        data: {
          agency_id: agency.agencyId,
          bio: record.bio,
          profile_image: record.profile_image,
          website: record.website,
          contact_email: record.contact_email,
          published: record.published,
        },
      })

      await tx.agentServiceArea.deleteMany({ where: { agent_id: current.agent_id } })
      for (const area of record.serviceAreas) {
        await tx.agentServiceArea.create({ data: { agent_id: current.agent_id, area } })
      }

      const row = await tx.agentProfile.findUniqueOrThrow({
        where: { agent_id: current.agent_id },
        select: OWN_PROFILE_SELECT,
      })

      return { found: true as const, agencyFound: true as const, row }
    }, TRANSACTION_OPTIONS)
  },
}
