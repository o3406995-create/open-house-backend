import type { Request, Response, NextFunction } from "express"
import { agencyDirectoryService } from "../services/agencyDirectory.service.js"
import { listAgenciesSchema } from "../validators/agency.validator.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"

export const agencyDirectoryController = {
  list: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = listAgenciesSchema.safeParse(req.query)

      if (!parsed.success) {
        return res.status(400).json({
          message: VALIDATION_ERROR_MESSAGE,
          errors: parsed.error.flatten().fieldErrors,
        })
      }

      const result = await agencyDirectoryService.list(parsed.data)
      return res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  },
}
