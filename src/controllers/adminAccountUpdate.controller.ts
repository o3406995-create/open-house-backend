import type { Request, Response, NextFunction } from "express"
import { adminAccountUpdateService } from "../services/adminAccountUpdate.service.js"
import { accountIdParamSchema, updateAccountSchema } from "../validators/accountUpdate.validator.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"

export const adminAccountUpdateController = {
  update: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const params = accountIdParamSchema.safeParse(req.params)

      if (!params.success) {
        return res.status(400).json({
          message: VALIDATION_ERROR_MESSAGE,
          errors: params.error.flatten().fieldErrors,
        })
      }

      const body = updateAccountSchema.safeParse(req.body)

      if (!body.success) {
        return res.status(400).json({
          message: VALIDATION_ERROR_MESSAGE,
          errors: body.error.flatten().fieldErrors,
        })
      }

      const result = await adminAccountUpdateService.update(params.data.id, body.data)
      return res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  },
}
