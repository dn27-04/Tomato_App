import { Router } from 'express'
import { protect } from '../middleware/authMiddleware.js'
import { authorize } from '../middleware/roleMiddleware.js'
import { validate, validateObjectIdParam } from '../middleware/validationMiddleware.js'
import { availabilitySchema, locationPingSchema } from '../middleware/schemas.js'
import {
  getMyRider,
  setAvailability,
  updateRiderLocation,
  getRiderOffers,
  acceptRiderOffer,
  rejectRiderOffer,
  getActiveDelivery,
} from '../controllers/riderController.js'

const router = Router()
router.use(protect)

router.get('/me', authorize('rider'), getMyRider)
router.patch('/me/availability', authorize('rider'), validate(availabilitySchema), setAvailability)
router.get('/me/active-delivery', authorize('rider'), getActiveDelivery)

router.post(
  '/:id/location',
  authorize('rider', 'admin'),
  validateObjectIdParam('id'),
  validate(locationPingSchema),
  updateRiderLocation,
)
router.get('/:id/offers', authorize('rider', 'admin'), validateObjectIdParam('id'), getRiderOffers)
router.post(
  '/:id/offers/:offerId/accept',
  authorize('rider'),
  validateObjectIdParam('id', 'offerId'),
  acceptRiderOffer,
)
router.post(
  '/:id/offers/:offerId/reject',
  authorize('rider'),
  validateObjectIdParam('id', 'offerId'),
  rejectRiderOffer,
)

export default router
