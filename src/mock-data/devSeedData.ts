import { ACCOUNT_STATUS_ACTIVE, ACCOUNT_STATUS_DISABLED, type AccountStatus } from "../constants/account.js"
import {
  NEW_OPEN_HOUSE_TYPE,
  OPEN_HOUSE_REMINDER_TYPE,
  newOpenHouseMessage,
  reminderMessage,
} from "../constants/openHouseNotification.js"
import {
  DEFAULT_TIME_ZONE,
  USER_OPEN_HOUSE_STATUS_ATTENDED,
  USER_OPEN_HOUSE_STATUS_EXPIRED,
} from "../constants/myOpenHouse.js"

// Accounts, agencies and activity for a database that is used for development. Everything that is a listing or an open house is
// named by its id in propertyMockData.ts and is read from there: the rows of the database are the same as what the mock provider
// serves, so the saved lists and the details of a listing agree with each other.
//
// Every account has the same password. It is written here on purpose: this data goes to a database on this computer only
// (see helper/localDatabase.ts).
export const DEMO_PASSWORD = "DemoPassword123!"
export const DEMO_TIME_ZONE = DEFAULT_TIME_ZONE

export type DemoRole = "USER" | "AGENT" | "ADMIN"

export interface DemoAccount {
  email: string
  name: string
  role: DemoRole
  status: AccountStatus
  phone: string | null
}

export interface DemoAgency {
  name: string
  address: string
  suburb: string
  state: string
  postcode: string
  phone: string
  email: string
  website: string
}

// The profile of an agent account (the account itself is in DEMO_AGENTS)
export interface DemoAgentProfile {
  email: string
  agencyName: string
  licenseNumber: string
  bio: string | null
  website: string | null
  contactEmail: string | null
  profileImage: string | null
  published: boolean
  serviceAreas: string[]
  // The listings that the agent follows (ids in propertyMockData.ts)
  tracks: string[]
}

export const DEMO_ADMIN: DemoAccount = {
  email: "dana.admin@example.com",
  name: "Dana Admin",
  role: "ADMIN",
  status: ACCOUNT_STATUS_ACTIVE,
  phone: null,
}

// The three people who try the site as a buyer. Alex has something in every list, Sam has a little, Jo has nothing (every empty
// state), and Casey is disabled (the lists of an admin).
export const DEMO_USERS: DemoAccount[] = [
  { email: "alex.user@example.com", name: "Alex Rivera", role: "USER", status: ACCOUNT_STATUS_ACTIVE, phone: "0400 111 001" },
  { email: "sam.user@example.com", name: "Sam Chen", role: "USER", status: ACCOUNT_STATUS_ACTIVE, phone: "0400 111 002" },
  { email: "jo.user@example.com", name: "Jo Patel", role: "USER", status: ACCOUNT_STATUS_ACTIVE, phone: null },
  { email: "casey.user@example.com", name: "Casey Disabled", role: "USER", status: ACCOUNT_STATUS_DISABLED, phone: null },
]

// The people who make the figures of an agent move: they save and show interest over the last year. They also fill the lists of
// an admin up to more than one page.
export const CROWD_SIZE = 14

export function crowdAccounts(): DemoAccount[] {
  return Array.from({ length: CROWD_SIZE }, (_, index) => {
    const number = String(index + 1).padStart(2, "0")

    return {
      email: `buyer${number}.user@example.com`,
      name: `Demo Buyer ${number}`,
      role: "USER" as const,
      status: ACCOUNT_STATUS_ACTIVE,
      phone: null,
    }
  })
}

export const DEMO_AGENCIES: DemoAgency[] = [
  {
    name: "Harbour Realty",
    address: "100 Eagle Street",
    suburb: "Brisbane",
    state: "QLD",
    postcode: "4000",
    phone: "07 3000 0001",
    email: "hello@harbour-realty.example.com",
    website: "https://harbour-realty.example.com",
  },
  {
    name: "River City Property",
    address: "25 Grey Street",
    suburb: "South Brisbane",
    state: "QLD",
    postcode: "4101",
    phone: "07 3000 0002",
    email: "hello@rivercity-property.example.com",
    website: "https://rivercity-property.example.com",
  },
  {
    name: "Southside Estates",
    address: "9 Boundary Street",
    suburb: "West End",
    state: "QLD",
    postcode: "4101",
    phone: "07 3000 0003",
    email: "hello@southside-estates.example.com",
    website: "https://southside-estates.example.com",
  },
]

export const DEMO_AGENTS: DemoAccount[] = [
  { email: "sarah.agent@example.com", name: "Sarah Mitchell", role: "AGENT", status: ACCOUNT_STATUS_ACTIVE, phone: "0400 123 456" },
  { email: "james.agent@example.com", name: "James Carter", role: "AGENT", status: ACCOUNT_STATUS_ACTIVE, phone: null },
  { email: "olivia.agent@example.com", name: "Olivia Nguyen", role: "AGENT", status: ACCOUNT_STATUS_ACTIVE, phone: "0411 222 333" },
  { email: "pat.agent@example.com", name: "Pat Draft", role: "AGENT", status: ACCOUNT_STATUS_ACTIVE, phone: null },
]

// Sarah has a full profile and follows two listings, James has a short one, Olivia has none of the optional fields, and Pat is
// not published (the directory must not show Pat).
export const DEMO_AGENT_PROFILES: DemoAgentProfile[] = [
  {
    email: "sarah.agent@example.com",
    agencyName: "Harbour Realty",
    licenseNumber: "QLD-100001",
    bio: "Sarah has sold homes in inner Brisbane for more than ten years and knows every street between the city and New Farm.",
    website: "https://harbour-realty.example.com/sarah",
    contactEmail: "sarah@harbour-realty.example.com",
    profileImage: "https://i.pravatar.cc/200?img=47",
    published: true,
    serviceAreas: ["Brisbane", "New Farm", "4000"],
    tracks: ["mock-1", "mock-4"],
  },
  {
    email: "james.agent@example.com",
    agencyName: "River City Property",
    licenseNumber: "QLD-100002",
    bio: "James looks after apartments along the river.",
    website: null,
    contactEmail: null,
    profileImage: null,
    published: true,
    serviceAreas: ["South Brisbane", "4101"],
    tracks: ["mock-2"],
  },
  {
    email: "olivia.agent@example.com",
    agencyName: "Southside Estates",
    licenseNumber: "QLD-100003",
    bio: null,
    website: null,
    contactEmail: null,
    profileImage: null,
    published: true,
    serviceAreas: [],
    tracks: [],
  },
  {
    email: "pat.agent@example.com",
    agencyName: "Harbour Realty",
    licenseNumber: "QLD-100004",
    bio: "This profile is not published yet.",
    website: null,
    contactEmail: null,
    profileImage: null,
    published: false,
    serviceAreas: ["Brisbane"],
    tracks: [],
  },
]

// Everything below is relative to the moment of the seed ("daysAgo" counts back from it), so the figures of an agent (the last
// 3 months, 6 months and year) always have something in them when the script is run again.

export interface DemoSave {
  email: string
  externalId: string
  daysAgo: number
  note: string | null
}

export interface DemoMyOpenHouse {
  email: string
  externalId: string
  openHouseExternalId: string
  daysAgo: number
  status: "UPCOMING" | typeof USER_OPEN_HOUSE_STATUS_ATTENDED | typeof USER_OPEN_HOUSE_STATUS_EXPIRED
  note: string | null
}

export interface DemoNotification {
  email: string
  externalId: string
  openHouseExternalId: string
  type: typeof NEW_OPEN_HOUSE_TYPE | typeof OPEN_HOUSE_REMINDER_TYPE
  message: string
  hoursAgo: number
  isRead: boolean
}

export const DEMO_SAVES: DemoSave[] = [
  { email: "alex.user@example.com", externalId: "mock-1", daysAgo: 20, note: "Lovely light. Ask about the school catchment and the age of the roof." },
  { email: "alex.user@example.com", externalId: "mock-2", daysAgo: 12, note: null },
  { email: "alex.user@example.com", externalId: "mock-4", daysAgo: 5, note: "Over budget, but worth seeing for the pool." },
  { email: "sam.user@example.com", externalId: "mock-1", daysAgo: 9, note: null },
  { email: "sam.user@example.com", externalId: "mock-5", daysAgo: 3, note: "A studio is enough to start with." },
]

// How long ago the first buyers saved the first listing (spread over the year) and the fourth (spread over the last 4 months); the last buyers only fill the lists of an admin
export const CROWD_SAVE_DAYS_MOCK_1 = [3, 10, 18, 27, 40, 55, 75, 100, 140, 190, 260, 330]
export const CROWD_SAVE_DAYS_MOCK_4 = [2, 6, 14, 30, 60, 120]

// How long ago the first buyers added the open house of the first listing to My Open Houses
export const CROWD_INTEREST_DAYS = [1, 4, 9, 22, 45, 80]

export const DEMO_MY_OPEN_HOUSES: DemoMyOpenHouse[] = [
  { email: "alex.user@example.com", externalId: "mock-1", openHouseExternalId: "mock-1-0", daysAgo: 2, status: "UPCOMING", note: "Bring the builder's report." },
  { email: "alex.user@example.com", externalId: "mock-4", openHouseExternalId: "mock-4-0", daysAgo: 1, status: "UPCOMING", note: null },
  { email: "alex.user@example.com", externalId: "mock-2", openHouseExternalId: "mock-2-0", daysAgo: 10, status: USER_OPEN_HOUSE_STATUS_ATTENDED, note: "The kitchen needs work, the view is worth it." },
  { email: "sam.user@example.com", externalId: "mock-2", openHouseExternalId: "mock-2-0", daysAgo: 8, status: USER_OPEN_HOUSE_STATUS_EXPIRED, note: null },
  { email: "sam.user@example.com", externalId: "mock-1", openHouseExternalId: "mock-1-1", daysAgo: 4, status: "UPCOMING", note: null },
]

export const DEMO_NOTIFICATIONS: DemoNotification[] = [
  {
    email: "alex.user@example.com",
    externalId: "mock-4",
    openHouseExternalId: "mock-4-0",
    type: NEW_OPEN_HOUSE_TYPE,
    message: newOpenHouseMessage("88 Placeholder Road, West End"),
    hoursAgo: 5,
    isRead: false,
  },
  {
    email: "alex.user@example.com",
    externalId: "mock-4",
    openHouseExternalId: "mock-4-0",
    type: OPEN_HOUSE_REMINDER_TYPE,
    message: reminderMessage("88 Placeholder Road, West End"),
    hoursAgo: 1,
    isRead: false,
  },
  {
    email: "alex.user@example.com",
    externalId: "mock-1",
    openHouseExternalId: "mock-1-0",
    type: NEW_OPEN_HOUSE_TYPE,
    message: newOpenHouseMessage("12 Example Street, Brisbane"),
    hoursAgo: 30,
    isRead: true,
  },
  {
    email: "sam.user@example.com",
    externalId: "mock-1",
    openHouseExternalId: "mock-1-1",
    type: NEW_OPEN_HOUSE_TYPE,
    message: newOpenHouseMessage("12 Example Street, Brisbane"),
    hoursAgo: 52,
    isRead: true,
  },
]

// Every account of this file, the one list that the reset and the sign-in table use
export function allDemoAccounts(): DemoAccount[] {
  return [DEMO_ADMIN, ...DEMO_USERS, ...crowdAccounts(), ...DEMO_AGENTS]
}

// The saves and the open houses of the crowd of buyers, in the same shape as the ones that are written by hand
export function crowdActivity(): { saves: DemoSave[]; myOpenHouses: DemoMyOpenHouse[] } {
  const buyers = crowdAccounts()
  const saves: DemoSave[] = []
  const myOpenHouses: DemoMyOpenHouse[] = []

  buyers.forEach((buyer, index) => {
    const first = CROWD_SAVE_DAYS_MOCK_1[index]
    const fourth = CROWD_SAVE_DAYS_MOCK_4[index]
    const interest = CROWD_INTEREST_DAYS[index]

    if (first !== undefined) saves.push({ email: buyer.email, externalId: "mock-1", daysAgo: first, note: null })
    if (fourth !== undefined) saves.push({ email: buyer.email, externalId: "mock-4", daysAgo: fourth, note: null })
    if (interest !== undefined) {
      myOpenHouses.push({
        email: buyer.email,
        externalId: "mock-1",
        openHouseExternalId: "mock-1-0",
        daysAgo: interest,
        status: "UPCOMING",
        note: null,
      })
    }
  })

  return { saves, myOpenHouses }
}
