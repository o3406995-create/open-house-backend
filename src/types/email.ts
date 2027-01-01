// What a caller gives to the email service
export interface EmailMessage {
  to: string
  subject: string
  html: string
  // Where a reply goes, when it is not the sender (the person who wrote to us, for example)
  replyTo?: string
}

// What a provider sends: the message, and the address it comes from
export interface EmailToSend extends EmailMessage {
  from: string
}
