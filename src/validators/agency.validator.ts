import { z } from "zod"
import { listSavedPropertiesSchema } from "./savedProperty.validator.js"
import { parseArea, type Area } from "../helper/agencyArea.js"
import { AGENCY_ERROR_AREA } from "../constants/agency.js"

// The agencies are paged like the saved properties (the same page and pageSize, so that the lists never
// disagree) and are asked for an area: a suburb or a postcode. What the schema gives is the area as it is read,
// not the text.
export const listAgenciesSchema = listSavedPropertiesSchema.extend({
  area: z
    .string(AGENCY_ERROR_AREA)
    .refine((value) => parseArea(value) !== null, AGENCY_ERROR_AREA)
    .transform((value) => parseArea(value) as Area),
})

export type ListAgenciesInput = z.infer<typeof listAgenciesSchema>
