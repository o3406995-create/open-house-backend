import { prisma } from "../lib/prisma.js"
import type { PropertyRecordInput } from "../mappers/propertyRecordMapper.js"
import { OPEN_HOUSE_STATUS_CANCELLED, OPEN_HOUSE_STATUS_SCHEDULED } from "../constants/myOpenHouse.js"
import { PROPERTY_STATUS_OFF_MARKET } from "../constants/listingSync.js"

export const listingSyncRepository = {
  // The listings of a data source that somebody cares about: saved by a user, added to My Open Houses
  // (through one of its open houses), or followed by an agent. Every other row is not looked at. The
  // listings that were written longest ago come first: a sync writes the row it looks at, so this
  // is the order of "looked at longest ago" without a column of its own.
  findWatched: (source: string, limit: number) => {
    return prisma.property.findMany({
      where: {
        source,
        external_id: { not: null },
        OR: [
          { savedBy: { some: {} } },
          { openHouses: { some: { userOpenHouses: { some: {} } } } },
          { trackedByAgents: { some: {} } },
        ],
      },
      select: { property_id: true, external_id: true },
      orderBy: [{ updated_at: "asc" }, { property_id: "asc" }],
      take: limit,
    })
  },

  // A listing that could not be checked goes to the back of the order, so that one listing that fails every
  // time does not hold up the ones behind it. Nothing else about it changes.
  touch: (propertyId: number, now: Date) => {
    return prisma.property.update({ where: { property_id: propertyId }, data: { updated_at: now } })
  },

  // The listing is still there: one transaction brings the snapshot in step with what the data source
  // says now (and brings the listing back when it had been marked off the market), and marks the open
  // houses that are still to come and that the data source no longer lists as cancelled (a moved open
  // house is listed again under another id by Domain, so the old one is gone). Returns how many open
  // houses were cancelled. Nothing here touches what a user has added to My Open Houses.
  refresh: (propertyId: number, record: PropertyRecordInput, listedExternalIds: string[], now: Date) => {
    const { external_id: _externalId, source: _source, ...snapshot } = record

    return prisma.$transaction(async (tx) => {
      await tx.property.update({ where: { property_id: propertyId }, data: snapshot })

      const cancelled = await tx.openHouse.updateMany({
        where: {
          property_id: propertyId,
          status: OPEN_HOUSE_STATUS_SCHEDULED,
          start_datetime: { gt: now },
          external_id: { notIn: listedExternalIds },
        },
        data: { status: OPEN_HOUSE_STATUS_CANCELLED },
      })

      return cancelled.count
    })
  },

  // The data source no longer has the listing: the snapshot stays (the saved lists, My Open Houses and
  // the figures of an agent read it), marked off the market, and every open house still to come is
  // cancelled. Returns how many open houses were cancelled.
  markOffMarket: (propertyId: number, now: Date) => {
    return prisma.$transaction(async (tx) => {
      await tx.property.update({ where: { property_id: propertyId }, data: { status: PROPERTY_STATUS_OFF_MARKET } })

      const cancelled = await tx.openHouse.updateMany({
        where: { property_id: propertyId, status: OPEN_HOUSE_STATUS_SCHEDULED, start_datetime: { gt: now } },
        data: { status: OPEN_HOUSE_STATUS_CANCELLED },
      })

      return cancelled.count
    })
  },
}
