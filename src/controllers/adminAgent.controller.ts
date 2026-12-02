import type { Request, Response, NextFunction } from "express"
import { adminAgentService } from "../services/adminAgent.service.js"
import { agentIdParamSchema } from "../validators/agentDirectory.validator.js"
import { updateAdminAgentSchema } from "../validators/adminAgent.validator.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"

export const adminAgentController = {
  get: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const params = agentIdParamSchema.safeParse(req.params)

      if (!params.success) {
        return res.status(400).json({
          message: VALIDATION_ERROR_MESSAGE,
          errors: params.error.flatten().fieldErrors,
        })
      }

      const result = await adminAgentService.get(params.data.id)
      return res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  },

  update: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const params = agentIdParamSchema.safeParse(req.params)

      if (!params.success) {
        return res.status(400).json({
          message: VALIDATION_ERROR_MESSAGE,
          errors: params.error.flatten().fieldErrors,
        })
      }

      const body = updateAdminAgentSchema.safeParse(req.body)

      if (!body.success) {
        return res.status(400).json({
          message: VALIDATION_ERROR_MESSAGE,
          errors: body.error.flatten().fieldErrors,
        })
      }

      const result = await adminAgentService.update(params.data.id, body.data)
      return res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  },

  remove: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const params = agentIdParamSchema.safeParse(req.params)

      if (!params.success) {
        return res.status(400).json({
          message: VALIDATION_ERROR_MESSAGE,
          errors: params.error.flatten().fieldErrors,
        })
      }

      await adminAgentService.remove(params.data.id)
      return res.status(204).send()
    } catch (err) {
      next(err)
    }
  },
}
