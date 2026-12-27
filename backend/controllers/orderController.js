import mongoose from 'mongoose'
import Order from '../models/Order.js'
import Restaurant from '../models/Restaurant.js'
import Rider from '../models/Rider.js'
import User from '../models/User.js'
import { ApiError, asyncHandler } from '../utils/ApiError.js'
import { escapeRegex, paginated, paginationFromQuery } from '../utils/jsonTransform.js'
import { populateOrderQuery, shapeOrder, shapeOrders } from '../utils/orderView.js'
import { buildTrackingSnapshot } from '../services/etaService.js'
import { createOrder, getHydratedOrder, transitionOrder } from '../services/orderService.js'
import { canTrackOrder } from '../sockets/trackingSocket.js'
import { ORDER_STATUS, ROLES } from '../utils/constants.js'

function orderResponse(order) {
  return {
    success: true,
    id: order.id,
    status: order.status,
    total: order.total,
    currency: order.currency,
    order,
  }
}

export const placeOrder = asyncHandler(async (req, res) => {
  const idempotencyKey = req.get('Idempotency-Key')
  const { order, replayed } = await createOrder({
    customerId: req.user._id,
    idempotencyKey,
    payload: req.body,
  })
  res.status(replayed ? 200 : 201).json({
    ...orderResponse(order),
    message: replayed ? 'Duplicate request returned the existing order' : 'Order placed. Complete payment to confirm it.',
    idempotentReplay: replayed,
  })
})

async function buildScopeFilter(user) {
  if (user.role === ROLES.ADMIN) return {}
  if (user.role === ROLES.CUSTOMER) return { customerId: user._id }
  if (user.role === ROLES.RESTAURANT) {
    const restaurant = await Restaurant.findOne({ ownerId: user._id }).select('_id')
    if (!restaurant) throw ApiError.notFound('Restaurant profile not found', 'RESTAURANT_NOT_FOUND')
    return { restaurantId: restaurant._id }
  }
  if (user.role === ROLES.RIDER) {
    const rider = await Rider.findOne({ userId: user._id }).select('_id')
    if (!rider) throw ApiError.notFound('Rider profile not found', 'RIDER_NOT_FOUND')
    return { riderId: rider._id }
  }
  return { _id: { $exists: false } }
}

export const listOrders = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginationFromQuery(req.query, { page: 1, limit: 20, maxLimit: 100 })
  const filter = await buildScopeFilter(req.user)
  if (req.query.status) filter.status = req.query.status
  if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus

  const search = String(req.query.search || '').trim()
  if (search) {
    const conditions = []
    if (/^[a-f\d]{24}$/i.test(search)) conditions.push({ _id: new mongoose.Types.ObjectId(search) })
    conditions.push({ deliveryAddress: new RegExp(escapeRegex(search), 'i') })
    if ([ROLES.ADMIN, ROLES.RESTAURANT].includes(req.user.role)) {
      const rx = new RegExp(escapeRegex(search), 'i')
      const [customers, restaurants] = await Promise.all([
        User.find({ role: ROLES.CUSTOMER, $or: [{ name: rx }, { email: rx }] }).select('_id').limit(100).lean(),
        Restaurant.find({ name: rx }).select('_id').limit(50).lean(),
      ])
      if (customers.length) conditions.push({ customerId: { $in: customers.map((c) => c._id) } })
      if (restaurants.length) conditions.push({ restaurantId: { $in: restaurants.map((r) => r._id) } })
    }
    filter.$or = conditions
  }

  const sortMap = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    total_desc: { total: -1 },
    total_asc: { total: 1 },
  }
  const sort = sortMap[req.query.sort] || sortMap.newest

  const [docs, total] = await Promise.all([
    populateOrderQuery(Order.find(filter).sort(sort).skip(skip).limit(limit)).lean({ virtuals: true }),
    Order.countDocuments(filter),
  ])
  const orders = shapeOrders(docs)
  res.json({ success: true, orders, ...paginated(orders, total, page, limit).pagination, pagination: paginated(orders, total, page, limit).pagination })
})

export const getOrder = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id).lean()
  if (!order) throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND')
  const allowed = await canTrackOrder(req.user, order)
  if (!allowed) throw ApiError.forbidden('You are not allowed to view this order', 'ORDER_FORBIDDEN')
  const hydrated = await getHydratedOrder(order._id)
  res.json(orderResponse(hydrated))
})

export const updateOrderStatus = asyncHandler(async (req, res) => {
  const order = await transitionOrder({
    orderId: req.params.id,
    targetStatus: req.body.status,
    actor: req.user,
    reason: req.body.reason,
  })
  res.json({ ...orderResponse(order), message: `Order status updated to ${order.status}` })
})

export const cancelOrder = asyncHandler(async (req, res) => {
  const order = await transitionOrder({
    orderId: req.params.id,
    targetStatus: ORDER_STATUS.CANCELLED,
    actor: req.user,
    reason: req.body.reason || 'Cancelled by customer',
  })
  res.json({ ...orderResponse(order), message: 'Order cancelled' })
})

export const trackOrder = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id).lean()
  if (!order) throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND')
  const allowed = await canTrackOrder(req.user, order)
  if (!allowed) throw ApiError.forbidden('You are not allowed to track this order', 'TRACKING_FORBIDDEN')
  const snapshot = await buildTrackingSnapshot(order._id)
  res.json({ success: true, tracking: snapshot, ...snapshot })
})

export { shapeOrder }
