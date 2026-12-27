import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { protect } from '../middleware/authMiddleware.js'
import { validate } from '../middleware/validationMiddleware.js'
import {
  registerSchema,
  loginSchema,
  adminLoginSchema,
  updateProfileSchema,
  changePasswordSchema,
} from '../middleware/schemas.js'
import {
  register,
  login,
  adminLogin,
  getMe,
  logout,
  updateMe,
  changePassword,
} from '../controllers/authController.js'

const router = Router()
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many authentication attempts. Try again later.', error: { code: 'RATE_LIMITED' } },
})

router.post('/register', authLimiter, validate(registerSchema), register)
router.post('/login', authLimiter, validate(loginSchema), login)
router.post('/admin/login', authLimiter, validate(adminLoginSchema), adminLogin)
router.get('/me', protect, getMe)
router.post('/logout', logout)
router.patch('/me', protect, validate(updateProfileSchema), updateMe)
router.patch('/me/password', protect, validate(changePasswordSchema), changePassword)

export default router
