import type { Response, NextFunction } from "express"
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js"
import { agentAnalyticsService } from "../services/agentAnalytics.service.js"
import { trackedIdParamSchema } from "../validators/agentProperty.validator.js"
import { analyticsQuerySchema } from "../validators/agentAnalytics.validator.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"

export const agentAnalyticsController = {
  get: async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const params = trackedIdParamSchema.safeParse(req.params)
      const query = analyticsQuerySchema.safeParse(req.query)

      if (!params.success || !query.success) {
        return res.status(400).json({
          message: VALIDATION_ERROR_MESSAGE,
          errors: {
            ...(params.success ? {} : params.error.flatten().fieldErrors),
            ...(query.success ? {} : query.error.flatten().fieldErrors),
          },
        })
      }

      const result = await agentAnalyticsService.get(Number(req.userId), params.data.trackedId, query.data.period)
      return res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  },
}
