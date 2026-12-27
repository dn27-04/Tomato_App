import User from '../models/User.js'
import { ApiError } from '../utils/ApiError.js'
import { verifyToken } from '../utils/generateToken.js'
import { env } from '../config/env.js'

export function extractToken(req) {
  const header = req.headers.authorization || ''
  if (header.startsWith('Bearer ')) return header.slice(7).trim()
  if (req.cookies?.[env.COOKIE_NAME]) return req.cookies[env.COOKIE_NAME]
  return null
}

export async function resolveUserFromToken(token) {
  if (!token) throw ApiError.unauthorized('Authentication required', 'UNAUTHORIZED')
  let payload
  try {
    payload = verifyToken(token)
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw ApiError.unauthorized('Session expired. Please log in again.', 'TOKEN_EXPIRED')
    }
    throw ApiError.unauthorized('Invalid authentication token', 'INVALID_TOKEN')
  }
  const user = await User.findById(payload.sub)
  if (!user) throw ApiError.unauthorized('Account no longer exists', 'INVALID_TOKEN')
  if (!user.isActive) throw ApiError.forbidden('Your account has been deactivated', 'ACCOUNT_DISABLED')
  return user
}

/** Require a valid JWT via Authorization: Bearer or the httpOnly cookie. */
export async function protect(req, _res, next) {
  try {
    const token = extractToken(req)
    req.user = await resolveUserFromToken(token)
    req.token = token
    next()
  } catch (error) {
    next(error)
  }
}

/** Attach req.user when a valid token exists, but never reject. */
export async function optionalAuth(req, _res, next) {
  try {
    const token = extractToken(req)
    if (token) req.user = await resolveUserFromToken(token)
  } catch {
    req.user = undefined
  }
  next()
}
