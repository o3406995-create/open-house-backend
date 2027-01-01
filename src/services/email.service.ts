import { z } from "zod"
import { AppError } from "../lib/AppError.js"
import { logEmailProvider } from "../providers/logEmailProvider.js"
import { resendEmailProvider } from "../providers/resendEmailProvider.js"
import type { EmailProvider } from "../providers/emailProvider.js"
import type { EmailMessage } from "../types/email.js"
import {
  DEFAULT_EMAIL_FROM,
  EMAIL_ERROR_INVALID_ADDRESS,
  EMAIL_ERROR_INVALID_SUBJECT,
  EMAIL_FROM_ENV,
  EMAIL_PROVIDER_ENV,
  EMAIL_PROVIDER_RESEND,
} from "../constants/email.js"

const addressSchema = z.email()
const LINE_BREAK = /[\r\n]/

// Whether emails are really sent. The name may have other capitals or spaces around it (Resend, "resend "): a typo in the
// settings of the host should not switch the sending off without a sign.
export function sendsRealEmails(): boolean {
  return process.env[EMAIL_PROVIDER_ENV]?.trim().toLowerCase() === EMAIL_PROVIDER_RESEND
}

function emailProvider(): EmailProvider {
  return sendsRealEmails() ? resendEmailProvider : logEmailProvider
}

export const emailService = {
  // Sends one email to one address. It throws when the address, the reply-to address or the subject is not valid (400), or when
  // the email service does not take the email (502, or 504 when it is too slow): the feature that calls it decides what that
  // means for the person.
  async send(message: EmailMessage): Promise<void> {
    const address = addressSchema.safeParse(message.to.trim())
    if (!address.success) throw new AppError(EMAIL_ERROR_INVALID_ADDRESS, 400)

    const replyTo = message.replyTo === undefined ? undefined : addressSchema.safeParse(message.replyTo.trim())
    if (replyTo && !replyTo.success) throw new AppError(EMAIL_ERROR_INVALID_ADDRESS, 400)

    const subject = message.subject.trim()
    if (subject === "" || LINE_BREAK.test(subject)) throw new AppError(EMAIL_ERROR_INVALID_SUBJECT, 400)

    await emailProvider().send({
      from: process.env[EMAIL_FROM_ENV] || DEFAULT_EMAIL_FROM,
      to: address.data,
      subject,
      html: message.html,
      ...(replyTo?.success ? { replyTo: replyTo.data } : {}),
    })
  },
}
