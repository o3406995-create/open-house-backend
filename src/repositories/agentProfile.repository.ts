import { prisma } from "../lib/prisma.js"
import { LISTED_AGENT } from "./listedAgent.js"

// What may leave in the public profile of an agent: the columns of the profile that are meant to be public, the
// license number (it is on a public register), the name and the phone of the account, and the contact details of the
// agency. Never the e-mail of the account (it is the login), the password, the status or the role.
const AGENT_PROFILE_SELECT = {
  agent_id: true,
  bio: true,
  profile_image: true,
  website: true,
  license_number: true,
  contact_email: true,
  user: { select: { name: true, phone: true } },
  // In the order that the agent added them: by id, so that the order does not depend on the collation of the database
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

export const agentProfileRepository = {
  // The agent that can be listed and whose public contact e-mail is one of these. Only the contact e-mail of the
  // profile is looked at, never the e-mail of the account (it is the login). The lowest id when several profiles share it.
  findListedIdByContactEmail: (emails: string[]) => {
    return prisma.agentProfile.findFirst({
      where: { contact_email: { in: emails }, ...LISTED_AGENT },
      select: { agent_id: true },
      orderBy: { agent_id: "asc" },
    })
  },

  // One agent that can be listed. Null when there is no profile with this id, and also when the account is
  // disabled, deleted or not an agent: the three look the same from outside.
  findListedById: (agentId: number) => {
    return prisma.agentProfile.findFirst({
      where: { agent_id: agentId, ...LISTED_AGENT },
      select: AGENT_PROFILE_SELECT,
    })
  },
}
