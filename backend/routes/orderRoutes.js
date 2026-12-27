import { Router } from 'express'
import { protect } from '../middleware/authMiddleware.js'
import { authorize } from '../middleware/roleMiddleware.js'
import { validate, validateObjectIdParam } from '../middleware/validationMiddleware.js'
import { createOrderSchema, orderStatusSchema, cancelOrderSchema, listQuerySchema } from '../middleware/schemas.js'
import {
  placeOrder,
  listOrders,
  getOrder,
  updateOrderStatus,
  cancelOrder,
  trackOrder,
} from '../controllers/orderController.js'

const router = Router()
router.use(protect)

router.post('/', authorize('customer'), validate(createOrderSchema), placeOrder)
router.get('/', validate(listQuerySchema, 'query'), listOrders)
router.get('/:id', validateObjectIdParam('id'), getOrder)
router.get('/:id/track', validateObjectIdParam('id'), trackOrder)
router.post('/:id/status', validateObjectIdParam('id'), validate(orderStatusSchema), updateOrderStatus)
router.post('/:id/cancel', validateObjectIdParam('id'), validate(cancelOrderSchema), cancelOrder)

export default router
