import { Router } from 'express'
import { protect } from '../middleware/authMiddleware.js'
import { authorize } from '../middleware/roleMiddleware.js'
import { validate, validateObjectIdParam } from '../middleware/validationMiddleware.js'
import {
  customerListQuerySchema,
  adminToggleSchema,
  restaurantAdminUpdateSchema,
  riderAdminUpdateSchema,
  paymentListQuerySchema,
  adminRetrySchema,
} from '../middleware/schemas.js'
import {
  getAnalytics,
  getLiveDispatch,
  listCustomers,
  toggleCustomer,
  listAdminRestaurants,
  updateAdminRestaurant,
  listAdminRiders,
  updateAdminRider,
  listAdminPayments,
  getAdminAiOperations,
  runDelayClassification,
  retryOrderDispatch,
  getAdminSettings,
} from '../controllers/adminController.js'

const router = Router()
router.use(protect, authorize('admin'))

router.get('/analytics', getAnalytics)
router.get('/live-dispatch', getLiveDispatch)

router.get('/customers', validate(customerListQuerySchema, 'query'), listCustomers)
router.patch('/customers/:id/status', validateObjectIdParam('id'), validate(adminToggleSchema), toggleCustomer)

router.get('/restaurants', listAdminRestaurants)
router.patch(
  '/restaurants/:id/status',
  validateObjectIdParam('id'),
  validate(restaurantAdminUpdateSchema),
  updateAdminRestaurant,
)

router.get('/riders', listAdminRiders)
router.patch('/riders/:id', validateObjectIdParam('id'), validate(riderAdminUpdateSchema), updateAdminRider)

router.get('/payments', validate(paymentListQuerySchema, 'query'), listAdminPayments)

router.get('/ai/operations', getAdminAiOperations)
router.post('/ai/classify', runDelayClassification)

router.post('/dispatch/:orderId/retry', validateObjectIdParam('orderId'), validate(adminRetrySchema), retryOrderDispatch)

router.get('/settings', getAdminSettings)

export default router
