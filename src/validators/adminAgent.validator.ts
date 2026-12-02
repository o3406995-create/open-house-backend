import { z } from "zod"
import { agencyInputSchema } from "./admin.validator.js"
import { agencyIdSchema, profileFieldSchemas } from "./agentProfile.validator.js"
import { accountFieldSchemas } from "./accountFields.validator.js"
import { AGENT_LICENSE_MAX_LENGTH, textError } from "../constants/admin.js"
import { AGENT_PROFILE_ERROR_AGENCY_BOTH } from "../constants/agentProfile.js"
import { ADMIN_UPDATE_EMPTY_PATH, ADMIN_UPDATE_ERROR_EMPTY } from "../constants/account.js"

const { contactEmail, bio, profileImage, website, serviceAreas, published } = profileFieldSchemas
const { name, email, phone, status } = accountFieldSchemas

// What an admin changes of an agent: only the fields that are given, at least one. The fields of the profile follow the
// same rules as when an agent changes their own profile (they are the same schemas). The password and the role cannot be
// changed here, and keys that are not listed are dropped. The agency is changed by agencyId or by agency, never by both;
// neither keeps it.
export const updateAdminAgentSchema = z
  .object({
    name,
    email,
    phone,
    status,
    licenseNumber: z
      .string()
      .trim()
      .min(1, textError("licenseNumber", AGENT_LICENSE_MAX_LENGTH))
      .max(AGENT_LICENSE_MAX_LENGTH, textError("licenseNumber", AGENT_LICENSE_MAX_LENGTH)),
    contactEmail,
    bio,
    profileImage,
    website,
    serviceAreas,
    published,
    agencyId: agencyIdSchema,
    agency: agencyInputSchema,
  })
  .partial()
  .refine((input) => Object.values(input).some((value) => value !== undefined), {
    message: ADMIN_UPDATE_ERROR_EMPTY,
    path: [ADMIN_UPDATE_EMPTY_PATH],
  })
  .refine((input) => input.agencyId === undefined || input.agency === undefined, {
    message: AGENT_PROFILE_ERROR_AGENCY_BOTH,
    path: ["agencyId"],
  })

export type UpdateAdminAgentInput = z.infer<typeof updateAdminAgentSchema>
