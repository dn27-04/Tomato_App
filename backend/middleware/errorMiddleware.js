import { ApiError, sendError } from '../utils/ApiError.js'
import { env } from '../config/env.js'

export function notFoundHandler(req, res) {
  return sendError(res, 404, `Route not found: ${req.method} ${req.originalUrl}`, 'ROUTE_NOT_FOUND')
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(error, req, res, _next) {
  if (res.headersSent) return

  if (error instanceof ApiError) {
    return sendError(res, error.statusCode, error.message, error.code, error.details)
  }
  if (error?.type === 'entity.parse.failed' || error instanceof SyntaxError) {
    return sendError(res, 400, 'Malformed JSON request body', 'INVALID_JSON')
  }
  if (error?.type === 'entity.too.large') {
    return sendError(res, 413, 'Request body is too large', 'PAYLOAD_TOO_LARGE')
  }
  if (error?.name === 'ValidationError') {
    const details = Object.values(error.errors || {}).map((item) => ({
      field: item.path,
      message: item.message,
    }))
    return sendError(res, 400, 'Data validation failed', 'VALIDATION_ERROR', details)
  }
  if (error?.name === 'CastError') {
    return sendError(res, 400, `Invalid value for ${error.path}`, 'INVALID_ID')
  }
  if (error?.code === 11000) {
    return sendError(res, 409, 'A record with these unique values already exists', 'DUPLICATE_KEY', error.keyValue)
  }
  if (error?.name === 'JsonWebTokenError' || error?.name === 'TokenExpiredError') {
    return sendError(res, 401, 'Invalid or expired authentication token', 'INVALID_TOKEN')
  }

  console.error(`[error] ${req.method} ${req.originalUrl}`, error)
  const message =
    env.isProduction || env.NODE_ENV === 'test'
      ? 'Something went wrong. Please try again.'
      : error?.message || 'Internal server error'
  return sendError(res, error?.statusCode || 500, message, error?.code || 'INTERNAL_ERROR')
}
