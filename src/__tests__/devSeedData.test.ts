import { describe, it, expect } from "@jest/globals"
import { mockProperties } from "../mock-data/propertyMockData.js"
import {
  CROWD_INTEREST_DAYS,
  CROWD_SAVE_DAYS_MOCK_1,
  CROWD_SAVE_DAYS_MOCK_4,
  CROWD_SIZE,
  DEMO_ADMIN,
  DEMO_AGENCIES,
  DEMO_AGENTS,
  DEMO_AGENT_PROFILES,
  DEMO_MY_OPEN_HOUSES,
  DEMO_NOTIFICATIONS,
  DEMO_PASSWORD,
  DEMO_SAVES,
  DEMO_USERS,
  allDemoAccounts,
  crowdAccounts,
  crowdActivity,
} from "../mock-data/devSeedData.js"
import { loginSchema, registerSchema } from "../validators/auth.validator.js"
import { toServiceAreaText, uniqueAreas } from "../helper/serviceAreas.js"
import { AGENT_PROFILE_MAX_SERVICE_AREAS } from "../constants/agentProfile.js"
import { ACCOUNT_STATUS_DISABLED } from "../constants/account.js"
import { NEW_OPEN_HOUSE_TYPE, OPEN_HOUSE_REMINDER_TYPE, newOpenHouseMessage, reminderMessage } from "../constants/openHouseNotification.js"

// The demo data is only data, but a wrong id in it stops the script half way through a database. These checks are the ones that do not
// need a database: that every name in it points at something that exists. The script itself is run against a database in
// src/__integration__/seedDev.int.test.ts.
const accounts = allDemoAccounts()
const byEmail = new Map(accounts.map((account) => [account.email, account]))
const property = (externalId: string) => mockProperties.find((item) => item.externalId === externalId)

const allSaves = () => [...DEMO_SAVES, ...crowdActivity().saves]
const allEntries = () => [...DEMO_MY_OPEN_HOUSES, ...crowdActivity().myOpenHouses]

describe("the demo accounts", () => {
  it("have e-mail addresses that are valid, in lower case, and only once", () => {
    const emails = accounts.map((account) => account.email)

    expect(new Set(emails).size).toBe(emails.length)
    for (const email of emails) {
      expect(email).toBe(email.toLowerCase())
      expect(registerSchema.shape.email.safeParse(email).success).toBe(true)
    }
  })

  it("share a password that the registration would accept and the login takes", () => {
    expect(registerSchema.shape.password.safeParse(DEMO_PASSWORD).success).toBe(true)
    expect(loginSchema.safeParse({ email: DEMO_ADMIN.email, password: DEMO_PASSWORD }).success).toBe(true)
  })

  it("have a name, and a role of each kind: one admin, users, agents", () => {
    for (const account of accounts) expect(account.name.trim()).not.toBe("")

    expect(accounts.filter((account) => account.role === "ADMIN")).toHaveLength(1)
    expect(DEMO_USERS.every((account) => account.role === "USER")).toBe(true)
    expect(DEMO_AGENTS.every((account) => account.role === "AGENT")).toBe(true)
    expect(crowdAccounts().every((account) => account.role === "USER")).toBe(true)
  })

  it("include a disabled account, for the lists of an admin", () => {
    expect(accounts.filter((account) => account.status === ACCOUNT_STATUS_DISABLED)).toHaveLength(1)
  })

  it("include enough buyers for the list of an admin to need a second page", () => {
    expect(crowdAccounts()).toHaveLength(CROWD_SIZE)
    expect(accounts.filter((account) => account.role !== "ADMIN").length).toBeGreaterThan(20)
  })
})

describe("the demo agents", () => {
  it("have exactly one profile each, and every profile is of an agent account", () => {
    const profiled = DEMO_AGENT_PROFILES.map((profile) => profile.email)

    expect(new Set(profiled).size).toBe(profiled.length)
    expect([...profiled].sort()).toEqual(DEMO_AGENTS.map((agent) => agent.email).sort())
    for (const email of profiled) expect(byEmail.get(email)?.role).toBe("AGENT")
  })

  it("work for an agency of the data", () => {
    const names = DEMO_AGENCIES.map((agency) => agency.name)

    expect(new Set(names).size).toBe(names.length)
    for (const profile of DEMO_AGENT_PROFILES) expect(names).toContain(profile.agencyName)
  })

  it("have service areas that the profile accepts, with no area twice", () => {
    for (const profile of DEMO_AGENT_PROFILES) {
      expect(profile.serviceAreas.length).toBeLessThanOrEqual(AGENT_PROFILE_MAX_SERVICE_AREAS)
      for (const area of profile.serviceAreas) expect(toServiceAreaText(area)).toBe(area)
      expect(uniqueAreas(profile.serviceAreas)).toEqual(profile.serviceAreas)
    }
  })

  it("link only with https, and one profile is not published so that the directory has something to hide", () => {
    for (const profile of DEMO_AGENT_PROFILES) {
      for (const link of [profile.website, profile.profileImage]) {
        if (link !== null) expect(link.startsWith("https://")).toBe(true)
      }
    }
    expect(DEMO_AGENT_PROFILES.filter((profile) => !profile.published)).toHaveLength(1)
  })

  it("follow listings that exist, each one once", () => {
    for (const profile of DEMO_AGENT_PROFILES) {
      expect(new Set(profile.tracks).size).toBe(profile.tracks.length)
      for (const externalId of profile.tracks) expect(property(externalId)).toBeDefined()
    }
  })
})

describe("the demo saves", () => {
  it("are of users, for listings that exist, once for each pair, and in the past", () => {
    const pairs = allSaves().map((save) => `${save.email}|${save.externalId}`)

    expect(new Set(pairs).size).toBe(pairs.length)
    for (const save of allSaves()) {
      expect(byEmail.get(save.email)?.role).toBe("USER")
      expect(property(save.externalId)).toBeDefined()
      expect(Number.isInteger(save.daysAgo) && save.daysAgo >= 1).toBe(true)
      if (save.note !== null) expect(save.note.trim()).not.toBe("")
    }
  })

  it("spread the crowd over the last year, so that every period of the figures has a different count", () => {
    const days = crowdActivity().saves.filter((save) => save.externalId === "mock-1").map((save) => save.daysAgo)

    expect(days.filter((day) => day <= 90).length).toBeGreaterThan(0)
    expect(days.filter((day) => day > 90 && day <= 180).length).toBeGreaterThan(0)
    expect(days.filter((day) => day > 180 && day < 365).length).toBeGreaterThan(0)
    expect(Math.max(...days)).toBeLessThan(365)
  })

  it("leave no day of the crowd out because the list is longer than the crowd", () => {
    for (const days of [CROWD_SAVE_DAYS_MOCK_1, CROWD_SAVE_DAYS_MOCK_4, CROWD_INTEREST_DAYS]) {
      expect(days.length).toBeLessThanOrEqual(CROWD_SIZE)
    }
  })
})

describe("the demo open houses of the users", () => {
  it("belong to the listing that they name, once for each pair", () => {
    const pairs = allEntries().map((entry) => `${entry.email}|${entry.openHouseExternalId}`)

    expect(new Set(pairs).size).toBe(pairs.length)
    for (const entry of allEntries()) {
      expect(byEmail.get(entry.email)?.role).toBe("USER")
      expect(property(entry.externalId)?.openHouses.map((openHouse) => openHouse.externalId)).toContain(entry.openHouseExternalId)
      if (entry.note !== null) expect(entry.note.trim()).not.toBe("")
    }
  })

  it("are attended or expired only when the open house is over, and upcoming only when it is not", () => {
    const now = new Date()

    for (const entry of allEntries()) {
      const openHouse = property(entry.externalId)?.openHouses.find((item) => item.externalId === entry.openHouseExternalId)
      const over = openHouse !== undefined && openHouse.endDatetime.getTime() <= now.getTime()

      expect(entry.status === "UPCOMING" ? !over : over).toBe(true)
    }
  })
})

describe("the demo notifications", () => {
  it("are of users, once for each user, open house and type, with the text that the application writes", () => {
    const keys = DEMO_NOTIFICATIONS.map((item) => `${item.email}|${item.openHouseExternalId}|${item.type}`)
    expect(new Set(keys).size).toBe(keys.length)

    for (const item of DEMO_NOTIFICATIONS) {
      const listing = property(item.externalId)

      expect(byEmail.get(item.email)?.role).toBe("USER")
      expect(listing?.openHouses.map((openHouse) => openHouse.externalId)).toContain(item.openHouseExternalId)
      const text = item.type === NEW_OPEN_HOUSE_TYPE ? newOpenHouseMessage : item.type === OPEN_HOUSE_REMINDER_TYPE ? reminderMessage : null
      expect(item.message).toBe(text?.(listing?.address ?? ""))
    }
  })

  it("have a read one and an unread one, so that the badge and the list both have something to show", () => {
    expect(DEMO_NOTIFICATIONS.some((item) => item.isRead)).toBe(true)
    expect(DEMO_NOTIFICATIONS.some((item) => !item.isRead)).toBe(true)
  })
})
