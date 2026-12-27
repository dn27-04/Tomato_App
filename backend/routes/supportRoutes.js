import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { protect } from '../middleware/authMiddleware.js'
import { authorize } from '../middleware/roleMiddleware.js'
import { validate } from '../middleware/validationMiddleware.js'
import { supportAskSchema } from '../middleware/schemas.js'
import { askSupport } from '../controllers/supportController.js'

const router = Router()
const supportLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 80,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many support questions. Please wait a moment.', error: { code: 'RATE_LIMITED' } },
})

router.post('/ask', protect, authorize('customer'), supportLimiter, validate(supportAskSchema), askSupport)

export default router
