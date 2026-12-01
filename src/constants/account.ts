// The states of an account that an admin can set it to. A deleted account is a different thing: see is_deleted.
export const ACCOUNT_STATUS_ACTIVE = "ACTIVE"
export const ACCOUNT_STATUS_DISABLED = "DISABLED"
export const ACCOUNT_STATUSES = [ACCOUNT_STATUS_ACTIVE, ACCOUNT_STATUS_DISABLED] as const

export type AccountStatus = (typeof ACCOUNT_STATUSES)[number]

export const ACCOUNT_ERROR_STATUS = `status must be ${ACCOUNT_STATUS_ACTIVE} or ${ACCOUNT_STATUS_DISABLED}`

// The kind of account that has an agent profile
export const ACCOUNT_ROLE_AGENT = "AGENT" as const

// An update that changes nothing is refused. The message is filed under this key, because the answer lists the errors by field.
export const ADMIN_UPDATE_EMPTY_PATH = "body"
export const ADMIN_UPDATE_ERROR_EMPTY = "Give at least one field to change."
