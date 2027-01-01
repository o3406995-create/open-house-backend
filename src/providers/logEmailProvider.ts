import type { EmailProvider } from "./emailProvider.js"

// Sends nothing. It is used while EMAIL_PROVIDER is not "resend", so that a computer without an API key can still run
// every feature that sends an email. The log does not hold the address or the text: they are data of a person.
export const logEmailProvider: EmailProvider = {
  async send() {
    console.log('Email not sent: EMAIL_PROVIDER is not "resend"')
  },
}
