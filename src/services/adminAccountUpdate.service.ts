import { adminAccountRepository } from "../repositories/adminAccount.repository.js"
import { adminAccountUpdateRepository } from "../repositories/adminAccountUpdate.repository.js"
import { userAccountService } from "./userAccount.service.js"
import { toAdminAccount } from "../mappers/adminAccountMapper.js"
import { AppError } from "../lib/AppError.js"
import { isTransactionConflictError, isUniqueConstraintError } from "../helper/prismaErrors.js"
import { ACCOUNT_ERROR_CONFLICT, ACCOUNT_ROLE_AGENT } from "../constants/account.js"
import { ADMIN_ERROR_EMAIL_TAKEN } from "../constants/admin.js"
import { USER_ERROR_NOT_FOUND } from "../constants/user.js"
import type { UpdateAccountInput } from "../validators/accountUpdate.validator.js"

export const adminAccountUpdateService = {
  // Changes what is given of the account of a user or an agent, and answers the account as it is afterwards, in the same
  // shape as an item of the list. The guard comes first, before anything is written: an id that is not valid, an account that
  // is not there or is deleted answers 404, and an admin answers 403.
  update: async (userId: number, input: UpdateAccountInput) => {
    await userAccountService.getManageableUser(userId)

    let result: Awaited<ReturnType<typeof adminAccountUpdateRepository.update>>

    try {
      result = await adminAccountUpdateRepository.update(userId, input)
    } catch (err) {
      // Two changes at the same moment: a clash of the unique e-mail, or one of the two transactions was aborted. Nothing of
      // the aborted one was written; trying again gives the clear answer.
      if (isUniqueConstraintError(err) || isTransactionConflictError(err)) {
        throw new AppError(ACCOUNT_ERROR_CONFLICT, 409)
      }
      throw err
    }

    // The account was deleted between the guard and the write
    if (result.kind === "not_found") {
      throw new AppError(USER_ERROR_NOT_FOUND, 404)
    }

    if (result.kind === "email_taken") {
      throw new AppError(ADMIN_ERROR_EMAIL_TAKEN, 409)
    }

    const info = result.row.role === ACCOUNT_ROLE_AGENT ? await adminAccountRepository.findAgentInfo([userId]) : []

    return { account: toAdminAccount(result.row, info[0]) }
  },
}
