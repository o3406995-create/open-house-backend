import { z } from "zod"
import {
  CONTACT_MESSAGE_MAX_LENGTH,
  CONTACT_NAME_MAX_LENGTH,
} from "../constants/contact.js"

const LINE_BREAK = /[\r\n]/

// The name goes into the subject of the email, so it is one line
export const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(CONTACT_NAME_MAX_LENGTH, `Name must be at most ${CONTACT_NAME_MAX_LENGTH} characters`)
    .refine((name) => !LINE_BREAK.test(name), "Name must be one line"),
  email: z.string().trim().toLowerCase().email("Invalid email address"),
  message: z
    .string()
    .trim()
    .min(1, "Message is required")
    .max(CONTACT_MESSAGE_MAX_LENGTH, `Message must be at most ${CONTACT_MESSAGE_MAX_LENGTH} characters`),
})

export type ContactInput = z.infer<typeof contactSchema>
