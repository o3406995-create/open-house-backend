import type { Response, NextFunction } from "express"
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js"
import { agentProfileEditService } from "../services/agentProfileEdit.service.js"
import { updateAgentProfileSchema } from "../validators/agentProfile.validator.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"

export const agentProfileEditController = {
  get: async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await agentProfileEditService.get(Number(req.userId))
      return res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  },

  update: async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = updateAgentProfileSchema.safeParse(req.body)

      if (!parsed.success) {
        return res.status(400).json({
          message: VALIDATION_ERROR_MESSAGE,
          errors: parsed.error.flatten().fieldErrors,
        })
      }

      const result = await agentProfileEditService.update(Number(req.userId), parsed.data)
      return res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  },
}
