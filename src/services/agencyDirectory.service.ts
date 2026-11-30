import { agencyDirectoryRepository } from "../repositories/agencyDirectory.repository.js"
import { matchesArea, sortAgenciesByName } from "../helper/agencyArea.js"
import { toAgencyListItem } from "../mappers/agencyDirectoryMapper.js"
import type { ListAgenciesInput } from "../validators/agency.validator.js"

export const agencyDirectoryService = {
  // The agencies in the area, by name, one page of them. All the agencies that have an agent are read and
  // the area, the order and the page are done here: the comparison of names depends on the collation of the
  // database, and the number of agencies is small.
  list: async ({ area, page, pageSize }: ListAgenciesInput) => {
    const rows = await agencyDirectoryRepository.listWithAgents()
    const inArea = sortAgenciesByName(rows.filter((row) => matchesArea(area, row)))

    const start = (page - 1) * pageSize

    return {
      agencies: inArea.slice(start, start + pageSize).map(toAgencyListItem),
      total: inArea.length,
      page,
      pageSize,
    }
  },
}
