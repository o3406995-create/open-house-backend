import { prisma } from "../lib/prisma.js"
import { LISTED_AGENT } from "./listedAgent.js"

// What may leave in a public list: the columns of the profile that are meant to be public, the name of the account
// (the name that the agent is known by) and where the agent works. Never the e-mail (it is the login), the phone
// or the password.
const AGENT_DIRECTORY_SELECT = {
  agent_id: true,
  bio: true,
  profile_image: true,
  website: true,
  user: { select: { name: true } },
  agency: { select: { agency_id: true, name: true, suburb: true, state: true, postcode: true } },
} as const

export const agentDirectoryRepository = {
  // Every agent that can be listed, of one agency when it is given. Which of them work in the area is decided in
  // the code and not in the query: whether "West End" and "west end" are equal in the database depends on the
  // collation (the local MySQL says yes, TiDB says no).
  listListed: (agencyId?: number) => {
    return prisma.agentProfile.findMany({
      where: { ...LISTED_AGENT, ...(agencyId === undefined ? {} : { agency_id: agencyId }) },
      select: AGENT_DIRECTORY_SELECT,
    })
  },
}
