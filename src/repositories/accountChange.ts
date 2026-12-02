import { given } from "../helper/given.js"
import type { AccountStatus } from "../constants/account.js"

// What an admin can change of an account, the same for every kind of account. A field that is not given stays undefined and
// is not written; null empties the phone. The password and the role are not here, so they cannot be written through this.
export interface AccountFields {
  name?: string | undefined
  email?: string | undefined
  phone?: string | null | undefined
  status?: AccountStatus | undefined
}

// Whether the e-mail that is asked for belongs to another account. Nothing is asked of the database when no e-mail is given,
// and the e-mail of the same account does not count, so that saving a name together with the old e-mail works. How the owner
// is found is handed in, so that this works inside any transaction.
export async function emailTakenByAnother(
  findOwner: (email: string) => Promise<{ user_id: number } | null>,
  userId: number,
  email: string | undefined,
): Promise<boolean> {
  if (email === undefined) return false

  const owner = await findOwner(email)

  return owner !== null && owner.user_id !== userId
}

// The columns of the account to write: only the fields that are given, and nothing else
export function accountColumns(fields: AccountFields) {
  return given({ name: fields.name, email: fields.email, phone: fields.phone, status: fields.status })
}
