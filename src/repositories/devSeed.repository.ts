import bcrypt from "bcrypt"
import { prisma } from "../lib/prisma.js"
import { BCRYPT_SALT_ROUNDS } from "../constants/auth.js"
import { mockProperties } from "../mock-data/propertyMockData.js"
import {
  DEMO_AGENCIES,
  DEMO_AGENT_PROFILES,
  DEMO_MY_OPEN_HOUSES,
  DEMO_NOTIFICATIONS,
  DEMO_PASSWORD,
  DEMO_SAVES,
  DEMO_TIME_ZONE,
  allDemoAccounts,
  crowdActivity,
  type DemoAccount,
} from "../mock-data/devSeedData.js"
import { toPropertyRecord } from "../mappers/propertyRecordMapper.js"
import { toOpenHouseRecord } from "../mappers/openHouseRecordMapper.js"

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

export interface DevSeedSummary {
  accounts: number
  agencies: number
  agentProfiles: number
  properties: number
  openHouses: number
  savedProperties: number
  myOpenHouses: number
  notes: number
  notifications: number
  trackedProperties: number
}

const before = (now: Date, days: number): Date => new Date(now.getTime() - days * DAY_MS)

export const devSeedRepository = {
  // Writes the demo data. It can be run again and again: every row is looked up by what is unique about it (the e-mail, the
  // name of the agency, the id of the listing) and is made or brought up to date, and nothing is written twice or deleted. The
  // dates are counted from `now`, so that running it again moves them forward.
  seed: async (now: Date = new Date()): Promise<DevSeedSummary> => {
    // One hash for every account: the password is the same for all of them
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, BCRYPT_SALT_ROUNDS)

    const userIds = new Map<string, number>()
    for (const account of allDemoAccounts()) {
      userIds.set(account.email, await upsertAccount(account, passwordHash))
    }

    const agencyIds = new Map<string, number>()
    for (const agency of DEMO_AGENCIES) {
      const existing = await prisma.agency.findFirst({ where: { name: agency.name }, select: { agency_id: true } })
      const saved = existing
        ? await prisma.agency.update({ where: { agency_id: existing.agency_id }, data: agency })
        : await prisma.agency.create({ data: agency })
      agencyIds.set(agency.name, saved.agency_id)
    }

    const agentIds = new Map<string, number>()
    for (const profile of DEMO_AGENT_PROFILES) {
      const userId = requireId(userIds, profile.email)
      const agencyId = requireId(agencyIds, profile.agencyName)
      const data = {
        agency_id: agencyId,
        license_number: profile.licenseNumber,
        bio: profile.bio,
        website: profile.website,
        contact_email: profile.contactEmail,
        profile_image: profile.profileImage,
        published: profile.published,
      }
      const agent = await prisma.agentProfile.upsert({
        where: { user_id: userId },
        create: { user_id: userId, ...data },
        update: data,
      })
      agentIds.set(profile.email, agent.agent_id)

      // The areas are replaced as a whole, so that a change in the data is a change in the database
      await prisma.agentServiceArea.deleteMany({ where: { agent_id: agent.agent_id } })
      if (profile.serviceAreas.length > 0) {
        await prisma.agentServiceArea.createMany({
          data: profile.serviceAreas.map((area) => ({ agent_id: agent.agent_id, area })),
        })
      }
    }

    // The listings and their open houses: the same ones that the mock provider serves
    const propertyIds = new Map<string, number>()
    const openHouseIds = new Map<string, number>()
    let openHouseCount = 0
    for (const detail of mockProperties) {
      const record = toPropertyRecord(detail)
      const property = await prisma.property.upsert({
        where: { source_external_id: { source: record.source, external_id: record.external_id } },
        create: { ...record, open_houses_seen_at: now },
        update: { ...record, open_houses_seen_at: now },
      })
      propertyIds.set(detail.externalId, property.property_id)

      for (const openHouse of detail.openHouses) {
        const openHouseRecord = toOpenHouseRecord(openHouse)
        const row = await prisma.openHouse.upsert({
          where: { property_id_external_id: { property_id: property.property_id, external_id: openHouseRecord.external_id } },
          create: { ...openHouseRecord, property_id: property.property_id },
          update: openHouseRecord,
        })
        openHouseIds.set(openHouse.externalId, row.openhouse_id)
        openHouseCount += 1
      }
    }

    const crowd = crowdActivity()
    const saves = [...DEMO_SAVES, ...crowd.saves]
    const entries = [...DEMO_MY_OPEN_HOUSES, ...crowd.myOpenHouses]
    let noteCount = 0

    for (const save of saves) {
      const userId = requireId(userIds, save.email)
      const propertyId = requireId(propertyIds, save.externalId)
      const savedAt = before(now, save.daysAgo)
      const row = await prisma.savedProperty.upsert({
        where: { user_id_property_id: { user_id: userId, property_id: propertyId } },
        create: { user_id: userId, property_id: propertyId, saved_at: savedAt },
        update: { saved_at: savedAt },
      })

      if (save.note !== null) {
        await prisma.note.upsert({
          where: { saved_property_id: row.saved_property_id },
          create: { user_id: userId, property_id: propertyId, saved_property_id: row.saved_property_id, content: save.note },
          update: { content: save.note },
        })
        noteCount += 1
      }
    }

    for (const entry of entries) {
      const userId = requireId(userIds, entry.email)
      const propertyId = requireId(propertyIds, entry.externalId)
      const openHouseId = requireId(openHouseIds, entry.openHouseExternalId)
      const addedAt = before(now, entry.daysAgo)
      const row = await prisma.userOpenHouse.upsert({
        where: { user_id_openhouse_id: { user_id: userId, openhouse_id: openHouseId } },
        create: { user_id: userId, openhouse_id: openHouseId, status: entry.status, created_at: addedAt },
        update: { status: entry.status, created_at: addedAt },
      })

      if (entry.note !== null) {
        await prisma.note.upsert({
          where: { user_openhouse_id: row.user_openHouse_id },
          create: { user_id: userId, property_id: propertyId, user_openhouse_id: row.user_openHouse_id, content: entry.note },
          update: { content: entry.note },
        })
        noteCount += 1
      }
    }

    for (const notification of DEMO_NOTIFICATIONS) {
      const userId = requireId(userIds, notification.email)
      const propertyId = requireId(propertyIds, notification.externalId)
      const openHouseId = requireId(openHouseIds, notification.openHouseExternalId)
      const data = {
        property_id: propertyId,
        message: notification.message,
        is_read: notification.isRead,
        created_at: new Date(now.getTime() - notification.hoursAgo * HOUR_MS),
      }
      await prisma.notification.upsert({
        where: { user_id_openhouse_id_type: { user_id: userId, openhouse_id: openHouseId, type: notification.type } },
        create: { user_id: userId, openhouse_id: openHouseId, type: notification.type, ...data },
        update: data,
      })
    }

    let trackedCount = 0
    for (const profile of DEMO_AGENT_PROFILES) {
      const agentId = requireId(agentIds, profile.email)
      for (const externalId of profile.tracks) {
        const propertyId = requireId(propertyIds, externalId)
        await prisma.agentTrackedProperty.upsert({
          where: { agent_id_property_id: { agent_id: agentId, property_id: propertyId } },
          create: { agent_id: agentId, property_id: propertyId },
          update: {},
        })
        trackedCount += 1
      }
    }

    return {
      accounts: userIds.size,
      agencies: agencyIds.size,
      agentProfiles: agentIds.size,
      properties: propertyIds.size,
      openHouses: openHouseCount,
      savedProperties: saves.length,
      myOpenHouses: entries.length,
      notes: noteCount,
      notifications: DEMO_NOTIFICATIONS.length,
      trackedProperties: trackedCount,
    }
  },

  // Removes the demo accounts and everything that hangs on them (their saves, notes, open houses, notifications, profiles and
  // followed listings), and the demo agencies that nobody else works for. The listings and their open houses stay: they are
  // the mock listings and anyone may have saved them. Nothing that is not demo data is touched.
  reset: async (): Promise<{ accounts: number; agencies: number }> => {
    const emails = allDemoAccounts().map((account) => account.email)
    const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { user_id: true } })
    const userIds = users.map((user) => user.user_id)

    await prisma.$transaction(async (tx) => {
      const profiles = await tx.agentProfile.findMany({ where: { user_id: { in: userIds } }, select: { agent_id: true } })
      const agentIds = profiles.map((profile) => profile.agent_id)

      await tx.notification.deleteMany({ where: { user_id: { in: userIds } } })
      await tx.note.deleteMany({ where: { user_id: { in: userIds } } })
      await tx.userOpenHouse.deleteMany({ where: { user_id: { in: userIds } } })
      await tx.savedProperty.deleteMany({ where: { user_id: { in: userIds } } })
      await tx.agentTrackedProperty.deleteMany({ where: { agent_id: { in: agentIds } } })
      await tx.agentServiceArea.deleteMany({ where: { agent_id: { in: agentIds } } })
      await tx.agentProfile.deleteMany({ where: { agent_id: { in: agentIds } } })
      await tx.activityLog.deleteMany({ where: { user_id: { in: userIds } } })
      await tx.user.deleteMany({ where: { user_id: { in: userIds } } })
    })

    // An agency that an account which is not demo data works for stays
    const agencies = await prisma.agency.deleteMany({
      where: { name: { in: DEMO_AGENCIES.map((agency) => agency.name) }, agents: { none: {} } },
    })

    return { accounts: userIds.length, agencies: agencies.count }
  },
}

async function upsertAccount(account: DemoAccount, passwordHash: string): Promise<number> {
  // The password, the status and the time zone are written every time, so that an account that was changed by hand is
  // an account that can be signed in to again
  const data = {
    name: account.name,
    password_hash: passwordHash,
    phone: account.phone,
    role: account.role,
    status: account.status,
    is_deleted: false,
    deleted_at: null,
    time_zone: DEMO_TIME_ZONE,
  }
  const user = await prisma.user.upsert({
    where: { email: account.email },
    create: { email: account.email, ...data },
    update: data,
  })

  return user.user_id
}

function requireId(ids: Map<string, number>, key: string): number {
  const id = ids.get(key)
  if (id === undefined) throw new Error(`The demo data names "${key}", which has not been made.`)

  return id
}

