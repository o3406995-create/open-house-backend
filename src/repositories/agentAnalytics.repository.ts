import { prisma } from "../lib/prisma.js"
import { OPEN_HOUSE_STATUS_SCHEDULED } from "../constants/myOpenHouse.js"
import { ANALYTICS_HISTORY_LIMIT, ANALYTICS_UPCOMING_LIMIT } from "../constants/agentAnalytics.js"

// The columns of an open house that leave this file: nothing about the users who added it
const OPEN_HOUSE_SELECT = {
  openhouse_id: true,
  external_id: true,
  start_datetime: true,
  end_datetime: true,
  status: true,
} as const

// Figures about one tracked property of an agent. They are numbers only: nothing about a user, a note or
// a person leaves this file.
export const agentAnalyticsRepository = {
  // The row of the watchlist with the stored snapshot of its property, only when it is the agent's own;
  // null when it does not exist or belongs to another agent
  findTracked: (agentId: number, trackedId: number) => {
    return prisma.agentTrackedProperty.findFirst({
      where: { tracked_id: trackedId, agent_id: agentId },
      include: { property: true },
    })
  },

  // How many users saved the property in the period. A user saves a property once, so a row is a user.
  countSaves: (propertyId: number, from: Date, to: Date) => {
    return prisma.savedProperty.count({
      where: { property_id: propertyId, saved_at: { gte: from, lte: to } },
    })
  },

  // How many different users added an open house of the property to My Open Houses in the period; a user
  // who added several counts once. Grouped by user and counted here, so that the dates go through Prisma
  // like everywhere else.
  countInterestedUsers: async (propertyId: number, from: Date, to: Date) => {
    const users = await prisma.userOpenHouse.groupBy({
      by: ["user_id"],
      where: { openHouse: { property_id: propertyId }, created_at: { gte: from, lte: to } },
    })
    return users.length
  },

  // The open houses that are still to come (scheduled and not finished), earliest first. One that has no
  // id at the data source cannot be shown and is left out.
  upcomingOpenHouses: (propertyId: number, now: Date) => {
    return prisma.openHouse.findMany({
      where: {
        property_id: propertyId,
        status: OPEN_HOUSE_STATUS_SCHEDULED,
        end_datetime: { gt: now },
        external_id: { not: null },
      },
      select: OPEN_HOUSE_SELECT,
      orderBy: [{ start_datetime: "asc" }, { openhouse_id: "asc" }],
      take: ANALYTICS_UPCOMING_LIMIT,
    })
  },

  // The open houses that finished in the period (whatever their state), the latest first
  finishedOpenHouses: (propertyId: number, from: Date, now: Date) => {
    return prisma.openHouse.findMany({
      where: {
        property_id: propertyId,
        end_datetime: { gte: from, lte: now },
        external_id: { not: null },
      },
      select: OPEN_HOUSE_SELECT,
      orderBy: [{ start_datetime: "desc" }, { openhouse_id: "desc" }],
      take: ANALYTICS_HISTORY_LIMIT,
    })
  },

  // How many users added each of these open houses to My Open Houses, whenever they did it
  entryCounts: async (openHouseIds: number[]): Promise<Map<number, number>> => {
    if (openHouseIds.length === 0) return new Map()

    const rows = await prisma.userOpenHouse.groupBy({
      by: ["openhouse_id"],
      where: { openhouse_id: { in: openHouseIds } },
      _count: { _all: true },
    })

    return new Map(rows.map((row) => [row.openhouse_id, row._count._all]))
  },

  // The moment of each save of the property in the period, and nothing else about it: the same bounds as the
  // count of the saves, so that the two always agree. A user saves a property once, so a moment is a user.
  saveMoments: async (propertyId: number, from: Date, to: Date): Promise<Date[]> => {
    const rows = await prisma.savedProperty.findMany({
      where: { property_id: propertyId, saved_at: { gte: from, lte: to } },
      select: { saved_at: true },
    })

    return rows.map((row) => row.saved_at)
  },

  // When each user added an open house of the property to My Open Houses in the period (the same bounds as the
  // count of the users). The id of the user is only there so that each user is counted once in a week or a
  // month: it goes no further than the trend.
  entryMoments: async (propertyId: number, from: Date, to: Date) => {
    const rows = await prisma.userOpenHouse.findMany({
      where: { openHouse: { property_id: propertyId }, created_at: { gte: from, lte: to } },
      select: { user_id: true, created_at: true },
    })

    return rows.map((row) => ({ userId: row.user_id, at: row.created_at }))
  },
}
