import { z } from "zod"
import { agencyInputSchema } from "./admin.validator.js"
import { toServiceAreaText, uniqueAreas } from "../helper/serviceAreas.js"
import { isWebAddress } from "../helper/webAddress.js"
import {
  ADMIN_ERROR_AGENCY_ID,
  ADMIN_ERROR_PHONE,
  AGENCY_EMAIL_MAX_LENGTH,
  AGENCY_PHONE_PATTERN,
  AGENT_NAME_MAX_LENGTH,
  textError,
} from "../constants/admin.js"
import { INT_COLUMN_MAX } from "../constants/ids.js"
import {
  AGENT_PROFILE_BIO_MAX_LENGTH,
  AGENT_PROFILE_ERROR_AGENCY_BOTH,
  AGENT_PROFILE_ERROR_AREAS,
  AGENT_PROFILE_ERROR_BIO,
  AGENT_PROFILE_ERROR_EMAIL,
  AGENT_PROFILE_ERROR_IMAGE,
  AGENT_PROFILE_ERROR_PUBLISHED,
  AGENT_PROFILE_ERROR_WEBSITE,
  AGENT_PROFILE_MAX_SERVICE_AREAS,
  AGENT_PROFILE_URL_MAX_LENGTH,
} from "../constants/agentProfile.js"

// Text with no space at the ends, which must not be empty
const text = (field: string, max: number) =>
  z.string().trim().min(1, textError(field, max)).max(max, textError(field, max))

// A text that may be left out. The key must be there: null, or blank, means "none". What is left is checked.
const nullableText = (
  check: (value: string) => boolean,
  message: string,
  normalize: (value: string) => string = (value) => value,
) =>
  z
    .string(message)
    .nullable()
    .transform((value) => (value === null || value.trim() === "" ? null : normalize(value.trim())))
    .refine((value) => value === null || check(value), message)

const isEmail = (value: string) =>
  value.length <= AGENCY_EMAIL_MAX_LENGTH && z.string().email().safeParse(value).success

const isLink = (value: string) => value.length <= AGENT_PROFILE_URL_MAX_LENGTH && isWebAddress(value)

// The rules of the fields of a profile, one by one. The update that an agent makes of their own profile asks for all of
// them, and the update that an admin makes asks for the ones that it changes. They are written once, so that the two
// cannot drift apart.
export const profileFieldSchemas = {
  name: text("name", AGENT_NAME_MAX_LENGTH),
  phone: nullableText((value) => AGENCY_PHONE_PATTERN.test(value), ADMIN_ERROR_PHONE),
  contactEmail: nullableText(isEmail, AGENT_PROFILE_ERROR_EMAIL, (value) => value.toLowerCase()),
  bio: nullableText((value) => value.length <= AGENT_PROFILE_BIO_MAX_LENGTH, AGENT_PROFILE_ERROR_BIO),
  profileImage: nullableText(isLink, AGENT_PROFILE_ERROR_IMAGE),
  website: nullableText(isLink, AGENT_PROFILE_ERROR_WEBSITE),
  serviceAreas: z
    .array(z.string(AGENT_PROFILE_ERROR_AREAS), AGENT_PROFILE_ERROR_AREAS)
    .max(AGENT_PROFILE_MAX_SERVICE_AREAS, AGENT_PROFILE_ERROR_AREAS)
    .transform((list) => list.map(toServiceAreaText))
    .refine((list) => list.every((item) => item !== null), AGENT_PROFILE_ERROR_AREAS)
    .transform((list) => uniqueAreas(list as string[])),
  published: z.boolean(AGENT_PROFILE_ERROR_PUBLISHED),
}

// The id of an agency that exists
export const agencyIdSchema = z
  .number()
  .int(ADMIN_ERROR_AGENCY_ID)
  .min(1, ADMIN_ERROR_AGENCY_ID)
  .max(INT_COLUMN_MAX, ADMIN_ERROR_AGENCY_ID)

// The profile of the agent, all of it: what is not given is not kept, so every field must be there (null or [] to
// empty it). Fields that are not listed here (a role, for instance) are dropped. The agency can be changed to one
// that exists (agencyId) or to a new one (agency); neither keeps it.
export const updateAgentProfileSchema = z
  .object({
    ...profileFieldSchemas,
    agencyId: agencyIdSchema.optional(),
    agency: agencyInputSchema.optional(),
  })
  .refine((input) => input.agencyId === undefined || input.agency === undefined, {
    message: AGENT_PROFILE_ERROR_AGENCY_BOTH,
    path: ["agencyId"],
  })

export type UpdateAgentProfileInput = z.infer<typeof updateAgentProfileSchema>
