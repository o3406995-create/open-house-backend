import { z } from "zod"
import {
  ACCOUNT_ERROR_PAGE,
  ACCOUNT_ERROR_PAGE_SIZE,
  ACCOUNT_ERROR_ROLE,
  ACCOUNT_ERROR_SEARCH,
  ACCOUNT_ERROR_STATUS,
  ACCOUNT_LIST_DEFAULT_PAGE,
  ACCOUNT_LIST_DEFAULT_PAGE_SIZE,
  ACCOUNT_LIST_MAX_PAGE_SIZE,
  ACCOUNT_LIST_ROLES,
  ACCOUNT_SEARCH_MAX_LENGTH,
  ACCOUNT_STATUSES,
} from "../constants/account.js"

// A word from the address that must be one of a list. It is read in capitals, so that "agent" is AGENT.
const oneOf = <T extends string>(list: readonly T[], message: string) =>
  z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .refine((value) => (list as readonly string[]).includes(value), message)
    .transform((value) => value as T)

// The accounts that an admin looks at: a part of the name or of the e-mail, the kind of account (never ADMIN), the status,
// and the page. What is not listed here is dropped.
export const listAccountsSchema = z.object({
  q: z.string().trim().min(1, ACCOUNT_ERROR_SEARCH).max(ACCOUNT_SEARCH_MAX_LENGTH, ACCOUNT_ERROR_SEARCH).optional(),
  role: oneOf(ACCOUNT_LIST_ROLES, ACCOUNT_ERROR_ROLE).optional(),
  status: oneOf(ACCOUNT_STATUSES, ACCOUNT_ERROR_STATUS).optional(),
  page: z.coerce.number().int(ACCOUNT_ERROR_PAGE).min(1, ACCOUNT_ERROR_PAGE).default(ACCOUNT_LIST_DEFAULT_PAGE),
  pageSize: z.coerce
    .number()
    .int(ACCOUNT_ERROR_PAGE_SIZE)
    .min(1, ACCOUNT_ERROR_PAGE_SIZE)
    .max(ACCOUNT_LIST_MAX_PAGE_SIZE, ACCOUNT_ERROR_PAGE_SIZE)
    .default(ACCOUNT_LIST_DEFAULT_PAGE_SIZE),
})

export type ListAccountsInput = z.infer<typeof listAccountsSchema>
