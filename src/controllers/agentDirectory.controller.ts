import type { Request, Response, NextFunction } from "express"
import { agentDirectoryService } from "../services/agentDirectory.service.js"
import { listAgentsSchema } from "../validators/agentDirectory.validator.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"

export const agentDirectoryController = {
  list: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = listAgentsSchema.safeParse(req.query)

      if (!parsed.success) {
        return res.status(400).json({
          message: VALIDATION_ERROR_MESSAGE,
          errors: parsed.error.flatten().fieldErrors,
        })
      }

      const result = await agentDirectoryService.list(parsed.data)
      return res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  },
}
