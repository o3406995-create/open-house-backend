import type { Request, Response, NextFunction } from "express"
import { contactSchema } from "../validators/contact.validator.js"
import { contactService } from "../services/contact.service.js"
import { CONTACT_MESSAGE_SENT } from "../constants/contact.js"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"

export const contactController = {
  send: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = contactSchema.safeParse(req.body)

      if (!parsed.success) {
        return res.status(400).json({
          message: VALIDATION_ERROR_MESSAGE,
          errors: parsed.error.flatten().fieldErrors,
        })
      }

      await contactService.send(parsed.data)

      return res.status(200).json({ message: CONTACT_MESSAGE_SENT })
    } catch (err) {
      next(err)
    }
  },
}
