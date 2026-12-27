import { ApiError } from '../utils/ApiError.js'

/** Role-based authorization. Usage: router.post('/', protect, authorize('admin'), handler) */
export function authorize(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized())
    if (!roles.includes(req.user.role)) {
      return next(
        ApiError.forbidden(
          `This action requires one of these roles: ${roles.join(', ')}`,
          'ROLE_FORBIDDEN',
        ),
      )
    }
    return next()
  }
}

export const requireRole = authorize
