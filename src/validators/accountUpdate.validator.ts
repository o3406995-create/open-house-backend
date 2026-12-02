import { z } from "zod"
import { positiveIntIdSchema } from "./positiveIntId.js"
import { accountFieldSchemas } from "./accountFields.validator.js"
import { ACCOUNT_ERROR_ID, ADMIN_UPDATE_EMPTY_PATH, ADMIN_UPDATE_ERROR_EMPTY } from "../constants/account.js"

// What an admin changes of an account: only the fields that are given, at least one. The password and the role cannot be
// changed here, and keys that are not listed are dropped.
export const updateAccountSchema = z
  .object({ ...accountFieldSchemas })
  .partial()
  .refine((input) => Object.values(input).some((value) => value !== undefined), {
    message: ADMIN_UPDATE_ERROR_EMPTY,
    path: [ADMIN_UPDATE_EMPTY_PATH],
  })

export type UpdateAccountInput = z.infer<typeof updateAccountSchema>

// The id of the account in the address: a positive whole number
export const accountIdParamSchema = z.object({ id: positiveIntIdSchema(ACCOUNT_ERROR_ID) })
