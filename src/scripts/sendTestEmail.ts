import "../lib/loadEnv.js"
import { emailService, sendsRealEmails } from "../services/email.service.js"

// Sends one test email through the same service that the features use: npm run mail:test -- you@example.com
const to = process.argv[2]
if (!to) {
  console.error("Usage: npm run mail:test -- you@example.com")
  process.exit(1)
}

console.log(sendsRealEmails() ? "Provider: resend" : 'Provider: none (EMAIL_PROVIDER is not "resend", so nothing is sent)')
try {
  await emailService.send({ to, subject: "Open House test", html: "<p>It works. This email was sent by the Open House backend.</p>" })
  console.log("Done.")
} catch (err) {
  console.error("Failed:", err instanceof Error ? err.message : err)
  process.exit(1)
}
