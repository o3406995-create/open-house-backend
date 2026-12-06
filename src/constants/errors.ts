// What the server answers when something goes wrong and no part of the code has answered itself
export const ERROR_INTERNAL = "Internal server error."
export const ERROR_ROUTE_NOT_FOUND = "Route not found."
export const ERROR_BAD_REQUEST = "Bad request."
export const ERROR_INVALID_JSON = "The request body is not valid JSON."
export const ERROR_BODY_TOO_LARGE = "The request body is too large."
export const ERROR_DUPLICATE = "That already exists."
export const ERROR_RECORD_NOT_FOUND = "Not found."
export const ERROR_CONFLICT = "The request conflicted with another request. Try again."

// What a route that reads a JSON body says when the body is not an object (there is none, it is an array, or it is not JSON at
// all), and the name of the field that the message is about
export const ERROR_BODY_NOT_OBJECT = "The request body must be a JSON object."
export const ERROR_BODY_FIELD = "body"

// The largest body of a JSON request (the default of the parser, written down)
export const JSON_BODY_LIMIT = "100kb"

// The types that the parser of the body puts on its errors, and the code of the database for a row that is not there
export const BODY_ERROR_TYPE_PARSE = "entity.parse.failed"
export const BODY_ERROR_TYPE_TOO_LARGE = "entity.too.large"
export const PRISMA_RECORD_NOT_FOUND_CODE = "P2025"
