// The address that receives what visitors write on the Contact Us page. It is a setting of the host: it is a real
// address of a person, so it is not written in a file that is committed. Empty, or not an address, switches the page off.
export const CONTACT_EMAIL_TO_ENV = "CONTACT_EMAIL_TO"

export const CONTACT_NAME_MAX_LENGTH = 100
export const CONTACT_MESSAGE_MAX_LENGTH = 2000

// The page is open to everybody, so anybody can make the server send an email to the owner. This is the most emails that
// it sends in one window, counted for all visitors together: it keeps the inbox, and the daily allowance of the email
// service, out of reach of a script. It is kept in memory, so a restart of the server starts the count again.
export const CONTACT_LIMIT_MAX = 10
export const CONTACT_LIMIT_WINDOW_MS = 60 * 60 * 1000

export const CONTACT_EMAIL_SUBJECT_PREFIX = "Open House contact form:"

export const CONTACT_MESSAGE_SENT = "Your message was sent."
export const CONTACT_ERROR_NOT_AVAILABLE = "Messages cannot be received right now."
export const CONTACT_ERROR_TOO_MANY = "Too many messages were sent. Try again later."
export const CONTACT_ERROR_NOT_SENT = "Your message could not be sent. Try again later."
