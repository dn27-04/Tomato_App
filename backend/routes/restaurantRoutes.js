import { Router } from 'express'
import { protect } from '../middleware/authMiddleware.js'
import { authorize } from '../middleware/roleMiddleware.js'
import { validate, validateObjectIdParam } from '../middleware/validationMiddleware.js'
import {
  menuItemCreateSchema,
  menuItemUpdateSchema,
  restaurantUpdateSchema,
} from '../middleware/schemas.js'
import {
  listRestaurants,
  getPopularItems,
  getRestaurant,
  getMyRestaurant,
  updateMyRestaurant,
  addMenuItem,
  updateMenuItem,
  deleteMenuItem,
  getRestaurantAnalytics,
} from '../controllers/restaurantController.js'

const router = Router()

// Restaurant owner routes (must be before /:id)
router.get('/me', protect, authorize('restaurant'), getMyRestaurant)
router.patch('/me', protect, authorize('restaurant'), validate(restaurantUpdateSchema), updateMyRestaurant)
router.get('/me/analytics', protect, authorize('restaurant'), getRestaurantAnalytics)
router.post('/me/menu', protect, authorize('restaurant'), validate(menuItemCreateSchema), addMenuItem)
router.patch(
  '/me/menu/:itemId',
  protect,
  authorize('restaurant'),
  validateObjectIdParam('itemId'),
  validate(menuItemUpdateSchema),
  updateMenuItem,
)
router.delete('/me/menu/:itemId', protect, authorize('restaurant'), validateObjectIdParam('itemId'), deleteMenuItem)

// Public browsing
router.get('/', listRestaurants)
router.get('/popular-items', getPopularItems)
router.get('/:id', validateObjectIdParam('id'), getRestaurant)

export default router
