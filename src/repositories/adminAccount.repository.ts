import { prisma } from "../lib/prisma.js"
import { ACCOUNT_LIST_ROLES, type AccountListRole, type AccountStatus } from "../constants/account.js"

// Explicit select, so that the password can never leave through a list
export const ACCOUNT_SELECT = {
  user_id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  status: true,
  created_at: true,
} as const

export interface AccountFilter {
  role?: AccountListRole | undefined
  status?: AccountStatus | undefined
}

export const adminAccountRepository = {
  // Every account that an admin can look at: not deleted, and a USER or an AGENT (the list says which kinds, so that an admin
  // is never in it). Newest first, by the moment of registration and then by id, which the database sorts without any
  // collation. The role and the status are exact capital words, so they are compared the same way everywhere. The search
  // of the name and the e-mail is not here but in the service, because whether two spellings are equal in the database
  // depends on its collation.
  findCandidates: ({ role, status }: AccountFilter) => {
    return prisma.user.findMany({
      where: {
        is_deleted: false,
        role: role ?? { in: [...ACCOUNT_LIST_ROLES] },
        ...(status === undefined ? {} : { status }),
      },
      select: ACCOUNT_SELECT,
      orderBy: [{ created_at: "desc" }, { user_id: "desc" }],
    })
  },

  // The id of the profile and the agency of the agents among these accounts. Nothing is asked when there is no id.
  findAgentInfo: async (userIds: number[]) => {
    if (userIds.length === 0) return []

    return prisma.agentProfile.findMany({
      where: { user_id: { in: userIds } },
      select: { user_id: true, agent_id: true, agency: { select: { agency_id: true, name: true } } },
    })
  },
}
