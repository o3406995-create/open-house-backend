import { prisma } from "../lib/prisma.js"
import { ACCOUNT_SELECT } from "./adminAccount.repository.js"
import { accountColumns, emailTakenByAnother, type AccountFields } from "./accountChange.js"
import { ACCOUNT_LIST_ROLES } from "../constants/account.js"

export const adminAccountUpdateRepository = {
  // One transaction. It looks first and writes after: the account must exist, must not be deleted, and must be a USER or an
  // AGENT (an admin can never be written through this, whatever the caller checked before), and the e-mail must not belong
  // to another account. When any of that fails, nothing has been written. Then only the fields that are given are written,
  // and the account is read again with the same columns that the list reads (the password is not one of them).
  update: (userId: number, fields: AccountFields) => {
    return prisma.$transaction(async (tx) => {
      const current = await tx.user.findFirst({
        where: { user_id: userId, is_deleted: false, role: { in: [...ACCOUNT_LIST_ROLES] } },
        select: { user_id: true },
      })
      if (!current) return { kind: "not_found" as const }

      const emailTaken = await emailTakenByAnother(
        (email) => tx.user.findUnique({ where: { email }, select: { user_id: true } }),
        userId,
        fields.email,
      )
      if (emailTaken) return { kind: "email_taken" as const }

      const columns = accountColumns(fields)
      const row =
        Object.keys(columns).length > 0
          ? await tx.user.update({ where: { user_id: userId }, data: columns, select: ACCOUNT_SELECT })
          : await tx.user.findUniqueOrThrow({ where: { user_id: userId }, select: ACCOUNT_SELECT })

      return { kind: "updated" as const, row }
    })
  },
}
