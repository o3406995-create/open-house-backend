import { normalizeAgencyName } from "./agency.js"

// By the name of the agent as it is compared (no difference between capitals and small letters, one space between
// words), and the one whose profile was made first when two have the same name. The list that was given is left
// as it was.
export function sortAgentsByName<T extends { agent_id: number; user: { name: string } }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const nameA = normalizeAgencyName(a.user.name)
    const nameB = normalizeAgencyName(b.user.name)

    if (nameA < nameB) return -1
    if (nameA > nameB) return 1
    return a.agent_id - b.agent_id
  })
}
