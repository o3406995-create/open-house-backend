// What a caller gives to the email service
export interface EmailMessage {
  to: string
  subject: string
  html: string
}

// What a provider sends: the message, and the address it comes from
export interface EmailToSend extends EmailMessage {
  from: string
}
