import type { EmailToSend } from "../types/email.js"

// A way to send one email. The service picks one: the real one (Resend) or the one that sends nothing.
export interface EmailProvider {
  send(email: EmailToSend): Promise<void>
}
