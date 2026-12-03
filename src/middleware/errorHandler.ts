import type { Request, Response, NextFunction } from "express"
import { AppError } from "../lib/AppError.js"
import {
  isRecordNotFoundError,
  isTransactionConflictError,
  isUniqueConstraintError,
} from "../helper/prismaErrors.js"
import {
  BODY_ERROR_TYPE_PARSE,
  BODY_ERROR_TYPE_TOO_LARGE,
  ERROR_BAD_REQUEST,
  ERROR_BODY_TOO_LARGE,
  ERROR_CONFLICT,
  ERROR_DUPLICATE,
  ERROR_INTERNAL,
  ERROR_INVALID_JSON,
  ERROR_RECORD_NOT_FOUND,
  ERROR_ROUTE_NOT_FOUND,
} from "../constants/errors.js"

interface ClientError {
  status: number
  type: unknown
}

// An error of the parser of the body (and of anything else that is made the same way): it carries its own status, and says
// that it is meant for the client. Only a 4xx counts: whatever else says about itself is not shown.
function asClientError(err: unknown): ClientError | null {
  if (typeof err !== "object" || err === null) return null

  const { status, expose, type } = err as { status?: unknown; expose?: unknown; type?: unknown }

  if (typeof status !== "number" || status < 400 || status > 499 || expose !== true) return null

  return { status, type }
}

function messageOf(error: ClientError): string {
  if (error.type === BODY_ERROR_TYPE_PARSE) return ERROR_INVALID_JSON
  if (error.type === BODY_ERROR_TYPE_TOO_LARGE) return ERROR_BODY_TOO_LARGE

  return ERROR_BAD_REQUEST
}

// The last stop of every error. What the code threw on purpose (AppError) is answered as it is; what the parser of the body
// refused is a 4xx; what the database refused is a 404 or a 409; and everything else is a 500 that tells nothing (the error
// itself goes to the log, never to the client).
export function errorHandler(err: unknown, _req: Request, res: Response, next: NextFunction) {
  // Something was sent already: all that is left is to hand the error on, and the default handler of Express closes the
  // connection
  if (res.headersSent) return next(err)

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ message: err.message })
  }

  const clientError = asClientError(err)
  if (clientError) {
    return res.status(clientError.status).json({ message: messageOf(clientError) })
  }

  if (isUniqueConstraintError(err)) return res.status(409).json({ message: ERROR_DUPLICATE })
  if (isTransactionConflictError(err)) return res.status(409).json({ message: ERROR_CONFLICT })
  if (isRecordNotFoundError(err)) return res.status(404).json({ message: ERROR_RECORD_NOT_FOUND })

  console.error(err)
  return res.status(500).json({ message: ERROR_INTERNAL })
}

// What no route answered: a path or a method that does not exist. It answers in JSON like everything else (Express answers with a
// page of HTML by default).
export function notFoundHandler(_req: Request, res: Response) {
  return res.status(404).json({ message: ERROR_ROUTE_NOT_FOUND })
}
