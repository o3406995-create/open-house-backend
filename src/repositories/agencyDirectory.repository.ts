import { prisma } from "../lib/prisma.js"
import { AGENCY_LISTED_ROLE, AGENCY_LISTED_STATUS } from "../constants/agency.js"

// An agent that can be listed: an agent account that is active and not deleted
const LISTED_AGENT = {
  user: { role: AGENCY_LISTED_ROLE, status: AGENCY_LISTED_STATUS, is_deleted: false },
} as const

// The columns of an agency that may leave, and the number of its listed agents. Nothing of an agent is read.
const AGENCY_DIRECTORY_SELECT = {
  agency_id: true,
  name: true,
  address: true,
  suburb: true,
  state: true,
  postcode: true,
  phone: true,
  email: true,
  website: true,
  _count: { select: { agents: { where: LISTED_AGENT } } },
} as const

export const agencyDirectoryRepository = {
  // Every agency that has at least one agent that can be listed. Which of them are in the area is decided in
  // the code and not in the query: whether "West End" and "west end" are equal in the database depends on the
  // collation (the local MySQL says yes, TiDB says no).
  listWithAgents: () => {
    return prisma.agency.findMany({
      where: { agents: { some: LISTED_AGENT } },
      select: AGENCY_DIRECTORY_SELECT,
    })
  },
}
