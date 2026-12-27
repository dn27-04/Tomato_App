import mongoose from 'mongoose'
import Restaurant from '../models/Restaurant.js'
import Order from '../models/Order.js'
import { ApiError, asyncHandler } from '../utils/ApiError.js'
import { fromGeoPoint, toGeoPoint } from '../utils/geo.js'
import { escapeRegex, paginated, paginationFromQuery } from '../utils/jsonTransform.js'
import { ORDER_STATUS, PAYMENT_STATUS, ROLES } from '../utils/constants.js'
import { getRestaurantForOwner } from '../services/orderService.js'

function shapeRestaurant(doc) {
  const raw = typeof doc.toObject === 'function' ? doc.toObject({ virtuals: true }) : { ...doc }
  return {
    ...raw,
    id: String(raw._id || raw.id),
    ownerId: raw.ownerId ? String(raw.ownerId._id || raw.ownerId) : undefined,
    location: fromGeoPoint(raw.location),
    menu: (raw.menu || []).map((item) => ({
      ...item,
      id: String(item._id || item.id),
    })),
    _id: undefined,
    __v: undefined,
  }
}

function istStartOfDay(now = new Date()) {
  const offset = 330 * 60 * 1000
  const shifted = new Date(now.getTime() + offset)
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - offset)
}

export const listRestaurants = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginationFromQuery(req.query, { page: 1, limit: 12, maxLimit: 50 })
  const filter = {}
  if (req.query.available === 'true') filter.isAvailable = true
  if (req.query.available === 'false') filter.isAvailable = false
  if (req.query.cuisine) filter.cuisine = new RegExp(escapeRegex(req.query.cuisine), 'i')
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(String(req.query.search).trim()), 'i')
    filter.$or = [{ name: rx }, { cuisine: rx }, { address: rx }, { 'menu.name': rx }, { 'menu.category': rx }]
  }
  const sort =
    req.query.sort === 'newest'
      ? { createdAt: -1 }
      : req.query.sort === 'delivery_fee'
        ? { deliveryFee: 1, rating: -1 }
        : { isAvailable: -1, rating: -1, ratingCount: -1 }
  const [docs, total] = await Promise.all([
    Restaurant.find(filter).sort(sort).skip(skip).limit(limit).lean({ virtuals: true }),
    Restaurant.countDocuments(filter),
  ])
  res.json({ success: true, restaurants: docs.map(shapeRestaurant), ...paginated([], total, page, limit).pagination, pagination: paginated([], total, page, limit).pagination })
})

/** GET /api/restaurants/popular-items — most ordered menu items from real orders. */
export const getPopularItems = asyncHandler(async (req, res) => {
  const limit = Math.min(12, Math.max(1, parseInt(req.query.limit, 10) || 6))
  const rows = await Order.aggregate([
    { $match: { status: { $ne: ORDER_STATUS.CANCELLED } } },
    { $unwind: '$items' },
    {
      $group: {
        _id: '$items.menuItemId',
        name: { $first: '$items.name' },
        price: { $first: '$items.price' },
        image: { $first: '$items.image' },
        quantitySold: { $sum: '$items.quantity' },
        orders: { $sum: 1 },
      },
    },
    { $sort: { quantitySold: -1 } },
    { $limit: limit },
  ])
  const ids = rows.map((row) => row._id).filter(Boolean)
  const restaurants = ids.length
    ? await Restaurant.find({ 'menu._id': { $in: ids } }).select('name address cuisine image rating deliveryFee prepTimeMinutes location menu.isAvailable').lean()
    : []
  const popularItems = []
  for (const row of rows) {
    const restaurant = restaurants.find((r) => (r.menu || []).some((item) => String(item._id) === String(row._id)))
    if (!restaurant) continue
    const menuItem = restaurant.menu.find((item) => String(item._id) === String(row._id))
    popularItems.push({
      menuItemId: String(row._id),
      name: row.name,
      description: menuItem?.description || '',
      price: row.price,
      image: row.image || menuItem?.image || '',
      category: menuItem?.category || 'Popular',
      isAvailable: menuItem?.isAvailable !== false && restaurant.isAvailable !== false,
      quantitySold: row.quantitySold,
      orders: row.orders,
      restaurant: {
        id: String(restaurant._id),
        name: restaurant.name,
        address: restaurant.address,
        cuisine: restaurant.cuisine,
        image: restaurant.image,
        rating: restaurant.rating,
        deliveryFee: restaurant.deliveryFee,
        prepTimeMinutes: restaurant.prepTimeMinutes,
        location: fromGeoPoint(restaurant.location),
        isAvailable: restaurant.isAvailable,
      },
    })
  }
  res.json({ success: true, popularItems })
})

export const getRestaurant = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.badRequest('Invalid restaurant id', 'INVALID_ID')
  const doc = await Restaurant.findById(req.params.id).lean({ virtuals: true })
  if (!doc) throw ApiError.notFound('Restaurant not found', 'RESTAURANT_NOT_FOUND')
  res.json({ success: true, restaurant: shapeRestaurant(doc) })
})

export const getMyRestaurant = asyncHandler(async (req, res) => {
  const restaurant = await getRestaurantForOwner(req.user._id)
  res.json({ success: true, restaurant: shapeRestaurant(restaurant) })
})

export const updateMyRestaurant = asyncHandler(async (req, res) => {
  const restaurant = await getRestaurantForOwner(req.user._id)
  const { location, ...rest } = req.body
  for (const key of ['name', 'phone', 'address', 'cuisine', 'image', 'deliveryFee', 'prepTimeMinutes', 'isAvailable', 'rating']) {
    if (rest[key] !== undefined) restaurant[key] = rest[key]
  }
  if (location) restaurant.location = toGeoPoint(location)
  if (req.body.phone !== undefined) req.user.phone = req.body.phone
  await Promise.all([restaurant.save(), req.user.save()])
  res.json({ success: true, message: 'Restaurant profile updated', restaurant: shapeRestaurant(restaurant) })
})

export const addMenuItem = asyncHandler(async (req, res) => {
  const restaurant = await getRestaurantForOwner(req.user._id)
  restaurant.menu.push(req.body)
  await restaurant.save()
  const created = restaurant.menu[restaurant.menu.length - 1]
  res.status(201).json({ success: true, message: 'Menu item added', item: created.toJSON(), restaurant: shapeRestaurant(restaurant) })
})

export const updateMenuItem = asyncHandler(async (req, res) => {
  const restaurant = await getRestaurantForOwner(req.user._id)
  const item = restaurant.menu.id(req.params.itemId)
  if (!item) throw ApiError.notFound('Menu item not found', 'MENU_ITEM_NOT_FOUND')
  for (const key of ['name', 'description', 'price', 'category', 'image', 'isAvailable']) {
    if (req.body[key] !== undefined) item[key] = req.body[key]
  }
  await restaurant.save()
  res.json({ success: true, message: 'Menu item updated', item: item.toJSON(), restaurant: shapeRestaurant(restaurant) })
})

export const deleteMenuItem = asyncHandler(async (req, res) => {
  const restaurant = await getRestaurantForOwner(req.user._id)
  const item = restaurant.menu.id(req.params.itemId)
  if (!item) throw ApiError.notFound('Menu item not found', 'MENU_ITEM_NOT_FOUND')
  item.deleteOne()
  await restaurant.save()
  res.json({ success: true, message: 'Menu item removed', restaurant: shapeRestaurant(restaurant) })
})

export const getRestaurantAnalytics = asyncHandler(async (req, res) => {
  const restaurant = await getRestaurantForOwner(req.user._id)
  const restaurantId = restaurant._id
  const todayStart = istStartOfDay()
  const weekStart = new Date(todayStart.getTime() - 6 * 24 * 60 * 60 * 1000)

  const [statusRows, todayRows, revenueRows, topItems] = await Promise.all([
    Order.aggregate([{ $match: { restaurantId } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Order.aggregate([
      { $match: { restaurantId, createdAt: { $gte: todayStart } } },
      {
        $group: {
          _id: null,
          orders: { $sum: 1 },
          revenue: {
            $sum: { $cond: [{ $eq: ['$paymentStatus', PAYMENT_STATUS.PAID] }, '$total', 0] },
          },
        },
      },
    ]),
    Order.aggregate([
      {
        $match: {
          restaurantId,
          paymentStatus: PAYMENT_STATUS.PAID,
          createdAt: { $gte: weekStart },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
          revenue: { $sum: '$total' },
          orders: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Order.aggregate([
      { $match: { restaurantId, status: { $ne: ORDER_STATUS.CANCELLED } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.name',
          quantity: { $sum: '$items.quantity' },
          revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } },
        },
      },
      { $sort: { quantity: -1 } },
      { $limit: 6 },
      { $project: { _id: 0, name: '$_id', quantity: 1, revenue: 1 } },
    ]),
  ])

  const byStatus = Object.fromEntries(Object.values(ORDER_STATUS).map((s) => [s, 0]))
  for (const row of statusRows) byStatus[row._id] = row.count
  const totalOrders = Object.values(byStatus).reduce((a, b) => a + b, 0)
  const completionRate = totalOrders
    ? Math.round(((byStatus[ORDER_STATUS.DELIVERED] || 0) / totalOrders) * 1000) / 10
    : 0

  const revenueMap = new Map(revenueRows.map((row) => [row._id, row]))
  const revenueTrend = []
  for (let i = 6; i >= 0; i -= 1) {
    const day = new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000)
    const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(day)
    const row = revenueMap.get(key)
    revenueTrend.push({
      date: key,
      label: day.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }),
      revenue: row?.revenue || 0,
      orders: row?.orders || 0,
    })
  }

  res.json({
    success: true,
    cards: {
      totalOrders,
      pendingOrders: byStatus[ORDER_STATUS.PLACED] || 0,
      preparingOrders: byStatus[ORDER_STATUS.ACCEPTED] || 0,
      readyOrders: byStatus[ORDER_STATUS.READY] || 0,
      pickedUpOrders: byStatus[ORDER_STATUS.PICKED_UP] || 0,
      completedOrders: byStatus[ORDER_STATUS.DELIVERED] || 0,
      cancelledOrders: byStatus[ORDER_STATUS.CANCELLED] || 0,
      todaysRevenue: todayRows[0]?.revenue || 0,
      todaysOrders: todayRows[0]?.orders || 0,
      completionRate,
    },
    revenueTrend,
    statusBreakdown: Object.entries(byStatus).map(([status, count]) => ({ status, count })),
    topItems,
    restaurant: shapeRestaurant(restaurant),
  })
})

export { shapeRestaurant, istStartOfDay, ROLES }
