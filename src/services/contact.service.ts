import { z } from "zod"
import { AppError } from "../lib/AppError.js"
import { emailService } from "./email.service.js"
import { escapeHtml } from "../helper/escapeHtml.js"
import { createRateLimiter } from "../helper/rateLimiter.js"
import type { ContactInput } from "../validators/contact.validator.js"
import {
  CONTACT_EMAIL_SUBJECT_PREFIX,
  CONTACT_EMAIL_TO_ENV,
  CONTACT_ERROR_NOT_AVAILABLE,
  CONTACT_ERROR_NOT_SENT,
  CONTACT_ERROR_TOO_MANY,
  CONTACT_LIMIT_MAX,
  CONTACT_LIMIT_WINDOW_MS,
} from "../constants/contact.js"

const addressSchema = z.email()
const limiter = createRateLimiter(CONTACT_LIMIT_MAX, CONTACT_LIMIT_WINDOW_MS)

// The text that a visitor wrote is escaped: in the email it is text, and never markup
function htmlOf({ name, email, message }: ContactInput): string {
  return [
    `<p><strong>Name:</strong> ${escapeHtml(name)}</p>`,
    `<p><strong>Email:</strong> ${escapeHtml(email)}</p>`,
    "<p><strong>Message:</strong></p>",
    `<div style="white-space: pre-wrap">${escapeHtml(message)}</div>`,
  ].join("\n")
}

export const contactService = {
  // Sends what a visitor wrote to the owner, with the address of the visitor as the address of the reply.
  // It throws a 503 when there is no address to send to, a 429 when too many were sent lately, and a 502
  // when the email service does not take the email (the visitor is not told why: that is for the log).
  async send(input: ContactInput): Promise<void> {
    const to = addressSchema.safeParse(process.env[CONTACT_EMAIL_TO_ENV]?.trim())
    if (!to.success) throw new AppError(CONTACT_ERROR_NOT_AVAILABLE, 503)

    if (!limiter.take()) throw new AppError(CONTACT_ERROR_TOO_MANY, 429)

    try {
      await emailService.send({
        to: to.data,
        subject: `${CONTACT_EMAIL_SUBJECT_PREFIX} ${input.name}`,
        html: htmlOf(input),
        replyTo: input.email,
      })
    } catch (err) {
      if (err instanceof AppError) throw new AppError(CONTACT_ERROR_NOT_SENT, 502)
      throw err
    }
  },
}
