import type { Request, Response, NextFunction } from "express"
import { adminAccountService } from "../services/adminAccount.service.js"
import { listAccountsSchema } from "../validators/accountList.validator.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"

export const adminAccountController = {
  list: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = listAccountsSchema.safeParse(req.query)

      if (!parsed.success) {
        return res.status(400).json({
          message: VALIDATION_ERROR_MESSAGE,
          errors: parsed.error.flatten().fieldErrors,
        })
      }

      const result = await adminAccountService.list(parsed.data)
      return res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  },
}
