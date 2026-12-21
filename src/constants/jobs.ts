export const JOB_SECRET_ENV = "JOB_SECRET"
export const JOB_SECRET_HEADER = "x-job-secret"

// A shorter secret is taken for a mistake: the jobs stay switched off
export const JOB_SECRET_MIN_LENGTH = 16

export const JOB_ERROR_NOT_FOUND = "Not found."
export const JOB_ERROR_UNAUTHORIZED = "Invalid job secret."

// The reminders can also be written by the server itself, once an hour, when it is awake. This is for a host
// where a call from outside does not always get through. It is off unless this variable is "true".
export const IN_PROCESS_REMINDERS_ENV = "REMINDERS_IN_PROCESS"
export const REMINDERS_INTERVAL_MS = 60 * 60 * 1000
// The first run, soon after the server starts: it may have been asleep through the last hours
export const REMINDERS_FIRST_RUN_DELAY_MS = 60 * 1000
