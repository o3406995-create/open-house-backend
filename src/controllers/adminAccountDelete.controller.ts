import type { Request, Response, NextFunction } from "express"
import { userAccountService } from "../services/userAccount.service.js"
import { accountIdParamSchema } from "../validators/accountUpdate.validator.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"

export const adminAccountDeleteController = {
  // Who may call this (ADMIN only) is enforced by requireAdmin on the route. Deleting an account is defined once, in
  // userAccountService.deleteUser, which the delete of an agent uses too.
  remove: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const params = accountIdParamSchema.safeParse(req.params)

      if (!params.success) {
        return res.status(400).json({
          message: VALIDATION_ERROR_MESSAGE,
          errors: params.error.flatten().fieldErrors,
        })
      }

      await userAccountService.deleteUser(params.data.id)
      return res.status(204).send()
    } catch (err) {
      next(err)
    }
  },
}
