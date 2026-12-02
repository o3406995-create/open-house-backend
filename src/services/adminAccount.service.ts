import { adminAccountRepository } from "../repositories/adminAccount.repository.js"
import { matchesAccountSearch, pageOf } from "../helper/accountSearch.js"
import { toAdminAccount } from "../mappers/adminAccountMapper.js"
import { ACCOUNT_ROLE_AGENT } from "../constants/account.js"
import type { ListAccountsInput } from "../validators/accountList.validator.js"

export const adminAccountService = {
  // The accounts that an admin can look at, newest first, a page at a time. The role and the status are asked of the
  // database; the search of the name and the e-mail is done here, on what came back, and so is the page. The agents on the
  // page get the id of their profile and the name of their agency.
  list: async ({ q, role, status, page, pageSize }: ListAccountsInput) => {
    const candidates = await adminAccountRepository.findCandidates({ role, status })
    const found = q === undefined ? candidates : candidates.filter((account) => matchesAccountSearch(account, q))
    const shown = pageOf(found, page, pageSize)

    const agents = await adminAccountRepository.findAgentInfo(
      shown.filter((account) => account.role === ACCOUNT_ROLE_AGENT).map((account) => account.user_id),
    )
    const agentOf = new Map(agents.map((agent) => [agent.user_id, agent]))

    return {
      accounts: shown.map((account) => toAdminAccount(account, agentOf.get(account.user_id))),
      total: found.length,
      page,
      pageSize,
    }
  },
}
