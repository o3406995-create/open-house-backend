// "resend" sends real emails through Resend. Anything else (or nothing) sends nothing: the email is only noted in the log.
export const EMAIL_PROVIDER_ENV = "EMAIL_PROVIDER"
export const EMAIL_PROVIDER_RESEND = "resend"

// The address the emails come from. Resend lets its test address send to the account owner only; a real address needs a
// domain that is verified with Resend.
export const EMAIL_FROM_ENV = "EMAIL_FROM"
export const DEFAULT_EMAIL_FROM = "onboarding@resend.dev"

export const RESEND_API_KEY_ENV = "RESEND_API_KEY"
export const RESEND_API_URL = "https://api.resend.com/emails"

export const EMAIL_REQUEST_TIMEOUT_MS = 10_000
export const EMAIL_TIMEOUT_ERROR_NAMES = ["TimeoutError", "AbortError"]

export const EMAIL_ERROR_INVALID_ADDRESS = "The email address is not valid."
export const EMAIL_ERROR_INVALID_SUBJECT = "The subject of an email must be one line of text."
export const EMAIL_ERROR_NO_KEY = "The email service has no API key."
export const EMAIL_ERROR_UNREACHABLE = "The email service could not be reached."
export const EMAIL_ERROR_TIMEOUT = "The email service took too long to answer."
export const EMAIL_ERROR_REJECTED = "The email service did not accept the email."
