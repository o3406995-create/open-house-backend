import "../lib/loadEnv.js"
import { prisma } from "../lib/prisma.js"
import { agentProfileService } from "../services/agentProfile.service.js"
import { agentIdParamSchema } from "../validators/agentDirectory.validator.js"

const row = (label: string, value: unknown) => console.log(label.padEnd(100), String(value))

// Everything this makes carries the tag, so that it can be found and removed again
const TAG = String(Date.now())
const created = { users: [] as number[], agencies: [] as number[] }
const ids = { alpha: 0, bare: 0, disabled: 0, deleted: 0, notAgent: 0 }

interface UserOptions {
  role?: "USER" | "AGENT"
  status?: string
  deleted?: boolean
  phone?: string | null
}

async function makeUser(label: string, name: string, options: UserOptions = {}) {
  const { role = "AGENT", status = "ACTIVE", deleted = false, phone = null } = options
  const made = await prisma.user.create({
    data: {
      name,
      email: `check-profile-${TAG}-${label}@example.com`,
      password_hash: "not-a-hash-secret",
      phone,
      role,
      status,
      is_deleted: deleted,
      deleted_at: deleted ? new Date() : null,
    },
  })
  created.users.push(made.user_id)
  return made.user_id
}

async function makeAgency() {
  const made = await prisma.agency.create({
    data: {
      name: "Zz Profile Realty",
      address: "1 Check Street",
      suburb: "Zzprofile",
      state: "QLD",
      postcode: "9891",
      phone: "07 1111 1111",
      email: "agency@zz-profile.example.com",
      website: "https://zz-profile.example.com",
    },
  })
  created.agencies.push(made.agency_id)
  return made.agency_id
}

interface ProfileOptions extends UserOptions {
  bio?: string | null
  website?: string | null
}

// The profile of an agent of the agency; answers the id of the profile
async function addAgent(agencyId: number, label: string, name: string, options: ProfileOptions = {}) {
  const { bio = null, website = null, ...account } = options
  const userId = await makeUser(label, name, account)
  const made = await prisma.agentProfile.create({
    data: { user_id: userId, agency_id: agencyId, license_number: `CHK-${TAG}-${label}`, bio, website },
    select: { agent_id: true },
  })
  return made.agent_id
}

// Asked the way the controller asks: the id goes through the validator, then the service
async function profile(agentId: number) {
  const { id } = agentIdParamSchema.parse({ id: String(agentId) })
  return agentProfileService.get(id)
}

// What a call that fails says: the status and the message
async function failure(call: Promise<unknown>): Promise<string> {
  try {
    await call
    return "no error"
  } catch (err) {
    const e = err as { statusCode?: number; message?: string }
    return `${e.statusCode} ${e.message}`
  }
}

// How many rows each table has, so that the end can be compared with the start
const sizes = async () =>
  (await Promise.all([prisma.user.count(), prisma.agency.count(), prisma.agentProfile.count()])).join(", ")

// Makes the agency and its agents. What the answers ought to be is written next to each check below.
async function seed() {
  const agency = await makeAgency()

  ids.alpha = await addAgent(agency, "alpha", "Zz Profile Agent", {
    phone: "0400 333 444",
    bio: "Zz bio",
    website: "https://agent.zz.example.com",
  })
  // An agent that has nothing but a name
  ids.bare = await addAgent(agency, "bare", "Zz Bare Agent")
  // Three profiles that cannot be shown: disabled, deleted, and an account that is not an agent
  ids.disabled = await addAgent(agency, "disabled", "Zz Disabled Agent", { status: "DISABLED" })
  ids.deleted = await addAgent(agency, "deleted", "Zz Deleted Agent", { deleted: true })
  ids.notAgent = await addAgent(agency, "user", "Zz User Account", { role: "USER" })
}

async function check() {
  const alpha = await profile(ids.alpha)
  row("1. the fields of an agent (agency,agentId,bio,licenseNumber,name,phone,profileImage,website)", Object.keys(alpha.agent).sort().join(","))
  row("   the fields of its agency (address,agencyId,email,name,phone,postcode,state,suburb,website)", Object.keys(alpha.agent.agency).sort().join(","))
  row("2. the values: name; license number is ours; phone; bio; e-mail of the agency; phone of the agency", [
    alpha.agent.name,
    alpha.agent.licenseNumber.startsWith("CHK-"),
    alpha.agent.phone,
    alpha.agent.bio,
    alpha.agent.agency.email,
    alpha.agent.agency.phone,
  ].join("; "))
  row("   (Zz Profile Agent; true; 0400 333 444; Zz bio; agency@zz-profile.example.com; 07 1111 1111)", "")

  const text = JSON.stringify(alpha)
  row("3. no login, no password, no role, no status in the answer (true)", !text.includes("check-profile-") && !text.includes("not-a-hash-secret") && !text.includes('"role"') && !text.includes('"status"'))

  const bare = await profile(ids.bare)
  row("4. an agent that has nothing: bio; phone; picture; website (null; null; null; null)", [bare.agent.bio, bare.agent.phone, bare.agent.profileImage, bare.agent.website].join("; "))

  const answers = await Promise.all([
    failure(profile(ids.disabled)),
    failure(profile(ids.deleted)),
    failure(profile(ids.notAgent)),
    failure(profile(2147483000)),
  ])
  row("5. disabled, deleted, not an agent, no such id: the same answer (404 Agent not found)", answers[0])
  row("   all four are the same (true)", new Set(answers).size === 1)
  row("6. an id that is not a number is refused before anything is asked (false)", agentIdParamSchema.safeParse({ id: "abc" }).success)
}

async function main() {
  const host = (process.env.DATABASE_URL ?? "").replace(/^[a-z]+:\/\/[^@]*@/i, "").split(/[/?]/)[0] ?? ""
  row("database host (must be local)", host)
  if (!/^(127\.0\.0\.1|localhost)(:|$)/.test(host)) {
    throw new Error("Refusing to run: this is not the local database")
  }

  const before = await sizes()
  row("rows of the tables before (users, agencies, profiles)", before)

  try {
    await seed()
    await check()
  } finally {
    await prisma.agentProfile.deleteMany({ where: { user_id: { in: created.users } } })
    await prisma.agency.deleteMany({ where: { agency_id: { in: created.agencies } } })
    await prisma.user.deleteMany({ where: { user_id: { in: created.users } } })
    row("cleaned up: every table has the rows it had (true)", (await sizes()) === before)
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
