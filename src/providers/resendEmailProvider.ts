import { AppError } from "../lib/AppError.js"
import {
  EMAIL_ERROR_NO_KEY,
  EMAIL_ERROR_REJECTED,
  EMAIL_ERROR_TIMEOUT,
  EMAIL_ERROR_UNREACHABLE,
  EMAIL_REQUEST_TIMEOUT_MS,
  EMAIL_TIMEOUT_ERROR_NAMES,
  RESEND_API_KEY_ENV,
  RESEND_API_URL,
} from "../constants/email.js"
import type { EmailToSend } from "../types/email.js"
import type { EmailProvider } from "./emailProvider.js"

// Whether an error says that the request was given up (the timeout of the request, or an abort)
function isTimeout(err: unknown): boolean {
  return typeof err === "object" && err !== null && "name" in err && EMAIL_TIMEOUT_ERROR_NAMES.includes(String(err.name))
}

// The name Resend gives to a failure (for example "validation_error"), when the answer has one. It is the only part of the
// answer that is logged: the text of an error can hold the address of a person.
async function errorNameOf(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json()
    if (typeof body === "object" && body !== null && "name" in body && typeof body.name === "string") return body.name
  } catch {
    // An answer that is not JSON has no name
  }
  return "unknown"
}

export const resendEmailProvider: EmailProvider = {
  async send(email: EmailToSend): Promise<void> {
    const apiKey = process.env[RESEND_API_KEY_ENV]
    if (!apiKey) throw new AppError(EMAIL_ERROR_NO_KEY, 500)

    let response: Response
    try {
      response = await fetch(RESEND_API_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: email.from,
          to: [email.to],
          subject: email.subject,
          html: email.html,
          ...(email.replyTo ? { reply_to: email.replyTo } : {}),
        }),
        signal: AbortSignal.timeout(EMAIL_REQUEST_TIMEOUT_MS),
      })
    } catch (err) {
      throw isTimeout(err) ? new AppError(EMAIL_ERROR_TIMEOUT, 504) : new AppError(EMAIL_ERROR_UNREACHABLE, 502)
    }

    if (!response.ok) {
      console.error(`Email service answered ${response.status} (${await errorNameOf(response)})`)
      throw new AppError(EMAIL_ERROR_REJECTED, 502)
    }
  },
}
