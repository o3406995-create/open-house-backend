import type { Request, Response, NextFunction } from "express"
import { VALIDATION_ERROR_MESSAGE } from "../constants/property.js"
import { ERROR_BODY_FIELD, ERROR_BODY_NOT_OBJECT } from "../constants/errors.js"

// For a route that reads a JSON body. The parser of the body leaves nothing in req.body when there is no body, or when it is not
// JSON, and the validator of the controller then has no field to name, so its answer says nothing. This answers for it: the same 400
// as the validators give, with the body named. A body that is an object goes on, even an empty one: the validator says what is missing.
// It goes after the check of the login, so that nobody who is not logged in learns anything from a 400.
export function requireJsonBody(req: Request, res: Response, next: NextFunction) {
  const body: unknown = req.body

  if (typeof body === "object" && body !== null && !Array.isArray(body)) return next()

  return res.status(400).json({
    message: VALIDATION_ERROR_MESSAGE,
    errors: { [ERROR_BODY_FIELD]: [ERROR_BODY_NOT_OBJECT] },
  })
}
