import { agentDirectoryRepository } from "../repositories/agentDirectory.repository.js"
import { matchesArea } from "../helper/agencyArea.js"
import { sortAgentsByName } from "../helper/agentSort.js"
import { toAgentListItem } from "../mappers/agentDirectoryMapper.js"
import type { ListAgentsInput } from "../validators/agentDirectory.validator.js"

export const agentDirectoryService = {
  // The agents that work in the area (the area of the agency that they work for), by name, one page of them. All
  // the agents that can be listed are read and the area, the order and the page are done here: the comparison of
  // names depends on the collation of the database, and the number of agents is small.
  list: async ({ area, agencyId, page, pageSize }: ListAgentsInput) => {
    const rows = await agentDirectoryRepository.listListed(agencyId)
    const inArea = sortAgentsByName(rows.filter((row) => matchesArea(area, row.agency)))

    const start = (page - 1) * pageSize

    return {
      agents: inArea.slice(start, start + pageSize).map(toAgentListItem),
      total: inArea.length,
      page,
      pageSize,
    }
  },
}
