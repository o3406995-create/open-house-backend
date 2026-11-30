import type { Request, Response, NextFunction } from "express"
import { agentProfileService } from "../services/agentProfile.service.js"
import { agentIdParamSchema } from "../validators/agentDirectory.validator.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"

export const agentProfileController = {
  get: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = agentIdParamSchema.safeParse(req.params)

      if (!parsed.success) {
        return res.status(400).json({
          message: VALIDATION_ERROR_MESSAGE,
          errors: parsed.error.flatten().fieldErrors,
        })
      }

      const result = await agentProfileService.get(parsed.data.id)
      return res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  },
}
