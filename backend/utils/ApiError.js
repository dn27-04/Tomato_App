export class ApiError extends Error {
  constructor(statusCode, message, code = 'ERROR', details) {
    super(message)
    this.statusCode = statusCode
    this.code = code
    this.details = details
    this.isApiError = true
  }

  static badRequest(message, code = 'BAD_REQUEST', details) {
    return new ApiError(400, message, code, details)
  }
  static unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED') {
    return new ApiError(401, message, code)
  }
  static forbidden(message = 'You are not allowed to access this resource', code = 'FORBIDDEN') {
    return new ApiError(403, message, code)
  }
  static notFound(message = 'Resource not found', code = 'NOT_FOUND') {
    return new ApiError(404, message, code)
  }
  static conflict(message, code = 'CONFLICT', details) {
    return new ApiError(409, message, code, details)
  }
}

/** Wrap async route handlers so rejected promises reach errorMiddleware. */
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next)
}

export function sendError(res, status, message, code, details) {
  const body = { success: false, message, error: { code } }
  if (details !== undefined) body.error.details = details
  return res.status(status).json(body)
}
