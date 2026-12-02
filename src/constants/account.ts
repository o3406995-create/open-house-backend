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

// The accounts that an admin can look at: every kind except ADMIN
export const ACCOUNT_LIST_ROLES = ["USER", "AGENT"] as const

export type AccountListRole = (typeof ACCOUNT_LIST_ROLES)[number]

export const ACCOUNT_SEARCH_MAX_LENGTH = 100
export const ACCOUNT_LIST_DEFAULT_PAGE = 1
export const ACCOUNT_LIST_DEFAULT_PAGE_SIZE = 20
export const ACCOUNT_LIST_MAX_PAGE_SIZE = 50

export const ACCOUNT_ERROR_SEARCH = `q must be 1 to ${ACCOUNT_SEARCH_MAX_LENGTH} characters`
export const ACCOUNT_ERROR_ROLE = `role must be ${ACCOUNT_LIST_ROLES.join(" or ")}`
export const ACCOUNT_ERROR_PAGE = "page must be a positive integer"
export const ACCOUNT_ERROR_PAGE_SIZE = `pageSize must be an integer between 1 and ${ACCOUNT_LIST_MAX_PAGE_SIZE}`

// Said when two changes of the same account meet
export const ACCOUNT_ERROR_CONFLICT = "The account was changed at the same time. Try again."

// The id of the account in the address
export const ACCOUNT_ERROR_ID = "id must be a positive integer"
