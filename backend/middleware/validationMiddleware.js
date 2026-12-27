import { ApiError } from '../utils/ApiError.js'

/**
 * Validate req[source] with a Zod schema. Parsed values replace the input so
 * controllers only see validated data.
 */
export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source])
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || source,
        message: issue.message,
      }))
      return next(ApiError.badRequest('Request validation failed', 'VALIDATION_ERROR', details))
    }
    req[source] = result.data
    return next()
  }
}

export function validateObjectIdParam(...names) {
  return (req, _res, next) => {
    const hex = /^[a-f\d]{24}$/i
    for (const name of names) {
      if (!hex.test(req.params[name] || '')) {
        return next(ApiError.badRequest(`Invalid ${name}`, 'INVALID_ID', [{ field: name, message: 'Must be a 24 character ObjectId' }]))
      }
    }
    return next()
  }
}
