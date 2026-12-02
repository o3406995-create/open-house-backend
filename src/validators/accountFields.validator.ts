import { z } from "zod"
import { profileFieldSchemas } from "./agentProfile.validator.js"
import { AGENCY_EMAIL_MAX_LENGTH } from "../constants/admin.js"
import { ACCOUNT_ERROR_STATUS, ACCOUNT_STATUSES, type AccountStatus } from "../constants/account.js"

// The fields of an account that an admin can change, the same for every kind of account. The name and the phone follow the
// rules of the profile of an agent (they are the same schemas), the e-mail is written the way registration and login write
// it (so that the account can log in with it), and the status is one of the two that an admin can set. They are written
// once, so that the change of an agent and the change of an account cannot drift apart.
export const accountFieldSchemas = {
  name: profileFieldSchemas.name,
  email: z.string().trim().toLowerCase().email().max(AGENCY_EMAIL_MAX_LENGTH),
  phone: profileFieldSchemas.phone,
  status: z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .refine((value) => (ACCOUNT_STATUSES as readonly string[]).includes(value), ACCOUNT_ERROR_STATUS)
    .transform((value) => value as AccountStatus),
}
