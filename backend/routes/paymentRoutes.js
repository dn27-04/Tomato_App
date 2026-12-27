import { Router } from 'express'
import { protect } from '../middleware/authMiddleware.js'
import { authorize } from '../middleware/roleMiddleware.js'
import { validate } from '../middleware/validationMiddleware.js'
import { mockCheckoutSchema } from '../middleware/schemas.js'
import { paymentWebhook, payWithMockProvider, getMyPayments } from '../controllers/paymentController.js'

const router = Router()

// Provider webhook: authenticated by HMAC signature over the raw body, not JWT.
router.post('/webhook', paymentWebhook)

// Server-side mock provider (trusted amount, signed server-side).
router.post('/mock-checkout', protect, authorize('customer'), validate(mockCheckoutSchema), payWithMockProvider)
router.get('/my', protect, authorize('customer'), getMyPayments)

export default router
