import { z } from "zod"
import { ANALYTICS_DEFAULT_PERIOD, ANALYTICS_ERROR_PERIOD } from "../constants/agentAnalytics.js"
import { isAnalyticsPeriod } from "../helper/analyticsPeriod.js"

// The period of the figures, from the query. Without one it is the default.
export const analyticsQuerySchema = z.object({
  period: z
    .string()
    .refine(isAnalyticsPeriod, ANALYTICS_ERROR_PERIOD)
    .optional()
    .transform((value) => value ?? ANALYTICS_DEFAULT_PERIOD),
})

export type AnalyticsQueryInput = z.infer<typeof analyticsQuerySchema>
