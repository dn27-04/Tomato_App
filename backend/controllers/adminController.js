import User from '../models/User.js'
import Restaurant from '../models/Restaurant.js'
import Rider from '../models/Rider.js'
import Order from '../models/Order.js'
import Payment from '../models/Payment.js'
import RiderOffer from '../models/RiderOffer.js'
import { env } from '../config/env.js'
import { ApiError, asyncHandler } from '../utils/ApiError.js'
import { escapeRegex, paginated, paginationFromQuery } from '../utils/jsonTransform.js'
import { ORDER_STATUS, PAYMENT_STATUS, OFFER_STATUS, ROLES, ACTIVE_ORDER_STATUSES } from '../utils/constants.js'
import { isGeminiConfigured } from '../config/gemini.js'
import { isRiderFresh } from '../services/locationService.js'
import { populateOrderQuery, shapeOrders } from '../utils/orderView.js'
import { shapeOffer } from '../utils/offerView.js'
import { shapeRestaurant, istStartOfDay } from './restaurantController.js'
import { shapeRider, effectiveStatus } from './riderController.js'
import { getAiOperations, classifyDelays } from '../services/geminiService.js'
import { retryDispatch } from '../services/dispatchService.js'
import { adminRoom, publishRealtime } from '../utils/realtime.js'
import { distanceKm, fromGeoPoint } from '../utils/geo.js'
import { estimateTravelMinutes } from '../utils/etaMath.js'

const DAY_MS = 24 * 60 * 60 * 1000

function dateKeyIST(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(date))
  const get = (type) => parts.find((p) => p.type === type)?.value
  return `${get('year')}-${get('month')}-${get('day')}`
}

function dayLabel(date) {
  return new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
}

/* ------------------------------------------------------------------ */
/* Analytics                                                           */
/* ------------------------------------------------------------------ */

export const getAnalytics = asyncHandler(async (_req, res) => {
  const now = new Date()
  const todayStart = istStartOfDay(now)
  const weekStart = new Date(todayStart.getTime() - 6 * DAY_MS)
  const twoWeekStart = new Date(todayStart.getTime() - 13 * DAY_MS)
  const currentHourStart = new Date(Math.floor(now.getTime() / 3600000) * 3600000)
  const dayAgoStart = new Date(currentHourStart.getTime() - 23 * 60 * 60 * 1000)

  const [
    statusRows,
    revenueRows,
    hourRows,
    dailyRows,
    avgTimeRows,
    totalRevenueRows,
    todayRevenueRows,
    ridersAll,
    totalCustomers,
    totalRestaurants,
    recentDocs,
  ] = await Promise.all([
    Order.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Order.aggregate([
      { $match: { paymentStatus: PAYMENT_STATUS.PAID, createdAt: { $gte: twoWeekStart } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
          revenue: { $sum: '$total' },
          orders: { $sum: 1 },
        },
      },
    ]),
    Order.aggregate([
      { $match: { createdAt: { $gte: dayAgoStart } } },
      {
        $group: {
          _id: { $hour: { date: '$createdAt', timezone: 'Asia/Kolkata' } },
          orders: { $sum: 1 },
          revenue: { $sum: { $cond: [{ $eq: ['$paymentStatus', PAYMENT_STATUS.PAID] }, '$total', 0] } },
        },
      },
    ]),
    Order.aggregate([
      { $match: { createdAt: { $gte: weekStart } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
          orders: { $sum: 1 },
          delivered: { $sum: { $cond: [{ $eq: ['$status', ORDER_STATUS.DELIVERED] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ['$status', ORDER_STATUS.CANCELLED] }, 1, 0] } },
        },
      },
    ]),
    Order.aggregate([
      { $match: { status: ORDER_STATUS.DELIVERED, deliveredAt: { $gte: twoWeekStart, $ne: null } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$deliveredAt', timezone: 'Asia/Kolkata' } },
          avgMinutes: { $avg: { $divide: [{ $subtract: ['$deliveredAt', '$createdAt'] }, 60000] } },
          orders: { $sum: 1 },
        },
      },
    ]),
    Order.aggregate([
      { $match: { paymentStatus: PAYMENT_STATUS.PAID } },
      { $group: { _id: null, revenue: { $sum: '$total' } } },
    ]),
    Order.aggregate([
      { $match: { paymentStatus: PAYMENT_STATUS.PAID, createdAt: { $gte: todayStart } } },
      { $group: { _id: null, revenue: { $sum: '$total' }, orders: { $sum: 1 } } },
    ]),
    Rider.find().populate('userId', 'name phone').lean({ virtuals: true }),
    User.countDocuments({ role: ROLES.CUSTOMER }),
    Restaurant.countDocuments(),
    populateOrderQuery(Order.find().sort({ createdAt: -1 }).limit(6)).lean({ virtuals: true }),
  ])

  const byStatus = Object.fromEntries(Object.values(ORDER_STATUS).map((s) => [s, 0]))
  for (const row of statusRows) byStatus[row._id] = row.count
  const totalOrders = Object.values(byStatus).reduce((sum, n) => sum + n, 0)
  const activeOrders = ACTIVE_ORDER_STATUSES.reduce((sum, s) => sum + (byStatus[s] || 0), 0)
  const completedOrders = byStatus[ORDER_STATUS.DELIVERED] || 0
  const cancelledOrders = byStatus[ORDER_STATUS.CANCELLED] || 0

  let availableRiders = 0
  let busyRiders = 0
  let offlineRiders = 0
  const riderUtil = []
  for (const rider of ridersAll) {
    const onlineFresh = rider.availability === 'online' && isRiderFresh(rider)
    if (!onlineFresh) offlineRiders += 1
    else if (rider.activeOrders > 0) busyRiders += 1
    else availableRiders += 1
    riderUtil.push({
      id: String(rider._id),
      name: rider.userId?.name || 'Rider',
      activeOrders: rider.activeOrders,
      capacity: rider.capacity,
      totalDeliveries: rider.totalDeliveries,
      utilizationPercent: Math.min(100, Math.round((rider.activeOrders / Math.max(1, rider.capacity)) * 100)),
      effectiveStatus: effectiveStatus(rider),
    })
  }
  riderUtil.sort((a, b) => b.utilizationPercent - a.utilizationPercent || b.totalDeliveries - a.totalDeliveries)

  const ordersPerHour = Array.from({ length: 24 }, (_, hour) => {
    const row = hourRows.find((r) => r._id === hour)
    return {
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      orders: row?.orders || 0,
      revenue: row?.revenue || 0,
    }
  })

  const dailyMap = new Map(dailyRows.map((r) => [r._id, r]))
  const dailyOrders = []
  for (let i = 6; i >= 0; i -= 1) {
    const day = new Date(todayStart.getTime() - i * DAY_MS)
    const key = dateKeyIST(day)
    const row = dailyMap.get(key)
    dailyOrders.push({
      date: key,
      label: dayLabel(day),
      orders: row?.orders || 0,
      delivered: row?.delivered || 0,
      cancelled: row?.cancelled || 0,
    })
  }

  const revenueMap = new Map(revenueRows.map((r) => [r._id, r]))
  const revenueTrends = []
  for (let i = 13; i >= 0; i -= 1) {
    const day = new Date(todayStart.getTime() - i * DAY_MS)
    const key = dateKeyIST(day)
    const row = revenueMap.get(key)
    revenueTrends.push({ date: key, label: dayLabel(day), revenue: row?.revenue || 0, orders: row?.orders || 0 })
  }

  const avgMap = new Map(avgTimeRows.map((r) => [r._id, r]))
  const averageDeliveryTime = []
  let weightedTotal = 0
  let weightedCount = 0
  for (let i = 13; i >= 0; i -= 1) {
    const day = new Date(todayStart.getTime() - i * DAY_MS)
    const key = dateKeyIST(day)
    const row = avgMap.get(key)
    weightedTotal += row?.avgMinutes ? row.avgMinutes * row.orders : 0
    weightedCount += row?.orders || 0
    averageDeliveryTime.push({
      date: key,
      label: dayLabel(day),
      avgMinutes: row?.avgMinutes ? Math.round(row.avgMinutes * 10) / 10 : 0,
      orders: row?.orders || 0,
    })
  }
  const avgDeliveryMinutes = avgTimeRows.length ? weightedTotal / Math.max(1, weightedCount) : 0

  const totalRevenue = totalRevenueRows[0]?.revenue || 0
  const completionDenominator = completedOrders + cancelledOrders
  const completionRate = completionDenominator
    ? Math.round((completedOrders / completionDenominator) * 1000) / 10
    : null

  res.json({
    success: true,
    generatedAt: now.toISOString(),
    cards: {
      totalOrders,
      activeOrders,
      completedOrders,
      cancelledOrders,
      availableRiders,
      busyRiders,
      offlineRiders,
      totalRiders: ridersAll.length,
      totalCustomers,
      totalRestaurants,
      totalRevenue,
      todaysRevenue: todayRevenueRows[0]?.revenue || 0,
      todaysOrders: todayRevenueRows[0]?.orders || 0,
      averageDeliveryTime: Math.round(avgDeliveryMinutes * 10) / 10,
      completionRate,
    },
    charts: {
      ordersPerHour: ordersPerHour.map(({ hour: _hour, ...rest }) => rest),
      dailyOrders,
      revenueTrends,
      riderUtilization: riderUtil.slice(0, 8),
      deliveryCompletionRate: [
        { name: 'Delivered', value: completedOrders },
        { name: 'Cancelled', value: cancelledOrders },
        { name: 'In progress', value: activeOrders },
      ],
      averageDeliveryTime,
    },
    recentOrders: shapeOrders(recentDocs),
  })
})

/* ------------------------------------------------------------------ */
/* Live dispatch map                                                   */
/* ------------------------------------------------------------------ */

export const getLiveDispatch = asyncHandler(async (_req, res) => {
  const now = new Date()
  const [riderDocs, restaurantDocs, orderDocs, offerDocs] = await Promise.all([
    Rider.find().populate('userId', 'name phone').lean({ virtuals: true }),
    Restaurant.find().select('name address location image cuisine isAvailable').lean({ virtuals: true }),
    populateOrderQuery(
      Order.find({ status: { $in: [ORDER_STATUS.READY, ORDER_STATUS.PICKED_UP] } }).sort({ createdAt: 1 }).limit(300),
    ).lean({ virtuals: true }),
    RiderOffer.find({ status: OFFER_STATUS.PENDING, expiresAt: { $gt: now } }).sort({ expiresAt: 1 }).lean(),
  ])

  const riders = riderDocs.map((r) => ({
    id: String(r._id),
    name: r.userId?.name || 'Rider',
    phone: r.userId?.phone || '',
    availability: r.availability,
    effectiveStatus: effectiveStatus(r),
    location: fromGeoPoint(r.currentLocation),
    activeOrders: r.activeOrders,
    capacity: r.capacity,
    availableCapacity: Math.max(0, r.capacity - r.activeOrders),
    totalDeliveries: r.totalDeliveries,
    lastLocationUpdate: r.lastLocationUpdate,
    isStale: !isRiderFresh(r),
    vehicle: r.vehicle,
  }))
  const riderMap = new Map(riders.map((r) => [r.id, r]))
  const orders = shapeOrders(orderDocs).map((order) => {
    const rider = riderMap.get(order.riderId)
    const riderLoc = rider?.location || order.rider?.location || null
    const restaurantLoc = order.restaurantLocation
    const destination = order.deliveryLocation
    let route = []
    let dist = 0
    if (riderLoc && order.status === ORDER_STATUS.READY && restaurantLoc) {
      route = [riderLoc, restaurantLoc, destination].filter(Boolean)
      dist = distanceKm(riderLoc, restaurantLoc) + (restaurantLoc && destination ? distanceKm(restaurantLoc, destination) : 0)
    } else if (riderLoc && destination) {
      route = [riderLoc, destination]
      dist = distanceKm(riderLoc, destination)
    } else if (restaurantLoc && destination) {
      route = [restaurantLoc, destination]
      dist = distanceKm(restaurantLoc, destination)
    }
    return {
      ...order,
      riderName: rider?.name || order.rider?.name || null,
      riderLocation: riderLoc,
      route,
      distanceKm: Number(dist.toFixed(2)),
      etaMinutes: Math.max(1, Math.ceil(estimateTravelMinutes(dist) + 2)),
      etaIsEstimate: true,
    }
  })
  const offers = await Promise.all(
    offerDocs.map(async (offer) => {
      const shaped = await shapeOffer(offer, now)
      return { ...shaped, riderName: riderMap.get(shaped.riderId)?.name || 'Rider' }
    }),
  )
  const restaurants = restaurantDocs.map((r) => ({
    id: String(r._id),
    name: r.name,
    address: r.address,
    location: fromGeoPoint(r.location),
    image: r.image,
    cuisine: r.cuisine,
    isAvailable: r.isAvailable,
  }))

  const stats = {
    available: riders.filter((r) => r.effectiveStatus === 'available').length,
    busy: riders.filter((r) => r.effectiveStatus === 'busy').length,
    offline: riders.filter((r) => r.effectiveStatus === 'offline').length,
    activeDeliveries: orders.filter((o) => o.riderId && [ORDER_STATUS.READY, ORDER_STATUS.PICKED_UP].includes(o.status)).length,
    waitingForRider: orders.filter((o) => o.status === ORDER_STATUS.READY && !o.riderId).length,
    openOffers: offers.length,
  }

  res.json({ success: true, generatedAt: now.toISOString(), riders, restaurants, orders, offers, stats })
})

/* ------------------------------------------------------------------ */
/* Customer management                                                 */
/* ------------------------------------------------------------------ */

export const listCustomers = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginationFromQuery(req.query, { page: 1, limit: 20, maxLimit: 100 })
  const filter = { role: ROLES.CUSTOMER }
  if (req.query.active === 'true') filter.isActive = true
  if (req.query.active === 'false') filter.isActive = false
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i')
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }]
  }
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean({ virtuals: true }),
    User.countDocuments(filter),
  ])
  const ids = users.map((u) => u._id)
  const stats = await Order.aggregate([
    { $match: { customerId: { $in: ids } } },
    {
      $group: {
        _id: '$customerId',
        totalOrders: { $sum: 1 },
        activeOrders: { $sum: { $cond: [{ $in: ['$status', ACTIVE_ORDER_STATUSES] }, 1, 0] } },
        totalSpent: { $sum: { $cond: [{ $eq: ['$paymentStatus', PAYMENT_STATUS.PAID] }, '$total', 0] } },
        lastOrderAt: { $max: '$createdAt' },
      },
    },
  ])
  const statMap = new Map(stats.map((s) => [String(s._id), s]))
  const customers = users.map((u) => ({
    id: String(u._id),
    name: u.name,
    email: u.email,
    phone: u.phone || '',
    isActive: u.isActive,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    stats: {
      totalOrders: statMap.get(String(u._id))?.totalOrders || 0,
      activeOrders: statMap.get(String(u._id))?.activeOrders || 0,
      totalSpent: statMap.get(String(u._id))?.totalSpent || 0,
      lastOrderAt: statMap.get(String(u._id))?.lastOrderAt || null,
    },
  }))
  res.json({ success: true, customers, ...paginated(customers, total, page, limit).pagination, pagination: paginated(customers, total, page, limit).pagination })
})

export const toggleCustomer = asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, role: ROLES.CUSTOMER })
  if (!user) throw ApiError.notFound('Customer not found', 'CUSTOMER_NOT_FOUND')
  user.isActive = req.body.isActive
  await user.save({ validateBeforeSave: false })
  res.json({ success: true, message: `Customer account ${user.isActive ? 'activated' : 'deactivated'}`, customer: { id: String(user._id), name: user.name, email: user.email, isActive: user.isActive } })
})

/* ------------------------------------------------------------------ */
/* Restaurant management                                               */
/* ------------------------------------------------------------------ */

export const listAdminRestaurants = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginationFromQuery(req.query, { page: 1, limit: 20, maxLimit: 100 })
  const filter = {}
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i')
    filter.$or = [{ name: rx }, { email: rx }, { address: rx }, { cuisine: rx }]
  }
  if (req.query.available === 'true') filter.isAvailable = true
  if (req.query.available === 'false') filter.isAvailable = false
  const [docs, total] = await Promise.all([
    Restaurant.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('ownerId', 'name email phone isActive').lean({ virtuals: true }),
    Restaurant.countDocuments(filter),
  ])
  const ids = docs.map((d) => d._id)
  const stats = await Order.aggregate([
    { $match: { restaurantId: { $in: ids } } },
    {
      $group: {
        _id: '$restaurantId',
        totalOrders: { $sum: 1 },
        deliveredOrders: { $sum: { $cond: [{ $eq: ['$status', ORDER_STATUS.DELIVERED] }, 1, 0] } },
        revenue: { $sum: { $cond: [{ $eq: ['$paymentStatus', PAYMENT_STATUS.PAID] }, '$total', 0] } },
      },
    },
  ])
  const statMap = new Map(stats.map((s) => [String(s._id), s]))
  const restaurants = docs.map((doc) => ({
    ...shapeRestaurant(doc),
    owner: doc.ownerId
      ? { id: String(doc.ownerId._id), name: doc.ownerId.name, email: doc.ownerId.email, phone: doc.ownerId.phone, isActive: doc.ownerId.isActive }
      : null,
    ownerId: doc.ownerId?._id ? String(doc.ownerId._id) : doc.ownerId,
    stats: {
      totalOrders: statMap.get(String(doc._id))?.totalOrders || 0,
      deliveredOrders: statMap.get(String(doc._id))?.deliveredOrders || 0,
      revenue: statMap.get(String(doc._id))?.revenue || 0,
    },
  }))
  res.json({ success: true, restaurants, ...paginated(restaurants, total, page, limit).pagination, pagination: paginated(restaurants, total, page, limit).pagination })
})

export const updateAdminRestaurant = asyncHandler(async (req, res) => {
  const restaurant = await Restaurant.findById(req.params.id)
  if (!restaurant) throw ApiError.notFound('Restaurant not found', 'RESTAURANT_NOT_FOUND')
  if (req.body.isAvailable !== undefined) restaurant.isAvailable = req.body.isAvailable
  if (req.body.ownerActive !== undefined) {
    await User.updateOne({ _id: restaurant.ownerId, role: ROLES.RESTAURANT }, { $set: { isActive: req.body.ownerActive } })
  }
  await restaurant.save()
  res.json({ success: true, message: 'Restaurant updated', restaurant: shapeRestaurant(restaurant) })
})

/* ------------------------------------------------------------------ */
/* Rider management                                                    */
/* ------------------------------------------------------------------ */

export const listAdminRiders = asyncHandler(async (req, res) => {
  const { page, limit } = paginationFromQuery(req.query, { page: 1, limit: 20, maxLimit: 100 })
  const riderFilter = {}
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i')
    const users = await User.find({ role: ROLES.RIDER, $or: [{ name: rx }, { email: rx }, { phone: rx }] }).select('_id').limit(500).lean()
    riderFilter.userId = { $in: users.map((u) => u._id) }
  }
  if (req.query.available === 'true') riderFilter.availability = 'online'

  const docs = await Rider.find(riderFilter)
    .sort({ updatedAt: -1 })
    .populate('userId', 'name email phone isActive')
    .lean({ virtuals: true })
  let riders = docs.map((doc) => {
    const shaped = shapeRider(doc)
    return {
      ...shaped,
      name: doc.userId?.name || 'Rider',
      email: doc.userId?.email || '',
      phone: doc.userId?.phone || '',
      isActive: doc.userId?.isActive ?? true,
    }
  })
  if (req.query.status) {
    riders = riders.filter((r) => r.effectiveStatus === req.query.status)
  }
  const total = riders.length
  const start = (page - 1) * limit
  const paged = riders.slice(start, start + limit)
  res.json({ success: true, riders: paged, ...paginated(paged, total, page, limit).pagination, pagination: paginated(paged, total, page, limit).pagination })
})

export const updateAdminRider = asyncHandler(async (req, res) => {
  const rider = await Rider.findById(req.params.id).populate('userId', 'name email phone')
  if (!rider) throw ApiError.notFound('Rider not found', 'RIDER_NOT_FOUND')
  if (req.body.capacity !== undefined) {
    if (req.body.capacity < rider.activeOrders) {
      throw ApiError.conflict(
        `Capacity cannot be lower than the rider's ${rider.activeOrders} active order(s)`,
        'CAPACITY_BELOW_ACTIVE',
      )
    }
    rider.capacity = req.body.capacity
  }
  if (req.body.availability !== undefined) rider.availability = req.body.availability
  await rider.save()
  if (req.body.isActive !== undefined) {
    await User.updateOne({ _id: rider.userId._id || rider.userId, role: ROLES.RIDER }, { $set: { isActive: req.body.isActive } })
  }
  const fresh = await Rider.findById(rider._id).populate('userId', 'name email phone isActive').lean({ virtuals: true })
  res.json({ success: true, message: 'Rider updated', rider: { ...shapeRider(fresh), name: fresh.userId?.name, email: fresh.userId?.email, isActive: fresh.userId?.isActive } })
})

/* ------------------------------------------------------------------ */
/* Payments                                                            */
/* ------------------------------------------------------------------ */

export const listAdminPayments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginationFromQuery(req.query, { page: 1, limit: 20, maxLimit: 100 })
  const paymentFilter = {}
  if (req.query.status) paymentFilter.paymentStatus = req.query.status

  if (req.query.search) {
    const search = String(req.query.search).trim()
    const orderConditions = []
    if (/^[a-f\d]{24}$/i.test(search)) orderConditions.push({ _id: search })
    const rx = new RegExp(escapeRegex(search), 'i')
    const customers = await User.find({ role: ROLES.CUSTOMER, $or: [{ name: rx }, { email: rx }] }).select('_id').limit(200).lean()
    if (customers.length) orderConditions.push({ customerId: { $in: customers.map((c) => c._id) } })
    const matchingOrders = await Order.find(orderConditions.length ? { $or: orderConditions } : { _id: null }).select('_id').limit(1000).lean()
    paymentFilter.orderId = { $in: matchingOrders.map((o) => o._id) }
  }

  const [payments, total, summaryRows] = await Promise.all([
    Payment.find(paymentFilter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean({ virtuals: true }),
    Payment.countDocuments(paymentFilter),
    Payment.aggregate([{ $group: { _id: '$paymentStatus', count: { $sum: 1 }, amount: { $sum: '$amount' } } }]),
  ])
  const orders = await Order.find({ _id: { $in: payments.map((p) => p.orderId) } })
    .populate('customerId', 'name email')
    .populate('restaurantId', 'name')
    .lean({ virtuals: true })
  const orderMap = new Map(orders.map((o) => [String(o._id), o]))
  const shaped = payments.map((payment) => {
    const order = orderMap.get(String(payment.orderId))
    return {
      id: String(payment._id),
      orderId: String(payment.orderId),
      amount: payment.amount,
      currency: payment.currency,
      paymentStatus: payment.paymentStatus,
      provider: payment.provider,
      webhookEventId: payment.webhookEventId || null,
      paidAt: payment.paidAt,
      refundedAt: payment.refundedAt,
      createdAt: payment.createdAt,
      orderStatus: order?.status || null,
      orderTotal: order?.total ?? payment.amount,
      customer: order?.customerId
        ? { id: String(order.customerId._id), name: order.customerId.name, email: order.customerId.email }
        : null,
      restaurantName: order?.restaurantId?.name || '',
    }
  })
  const summary = { paid: 0, pending: 0, failed: 0, refunded: 0, counts: {} }
  for (const row of summaryRows) {
    summary[row._id] = row.amount || 0
    summary.counts[row._id] = row.count || 0
  }
  res.json({
    success: true,
    payments: shaped,
    summary,
    ...paginated(shaped, total, page, limit).pagination,
    pagination: paginated(shaped, total, page, limit).pagination,
  })
})

/* ------------------------------------------------------------------ */
/* AI Operations, settings, retry, public stats                        */
/* ------------------------------------------------------------------ */

export const getAdminAiOperations = asyncHandler(async (_req, res) => {
  const data = await getAiOperations()
  res.json({ success: true, ...data })
})

export const runDelayClassification = asyncHandler(async (_req, res) => {
  const result = await classifyDelays({ limit: 30 })
  await publishRealtime(adminRoom(), 'ai:update', { type: 'delay_classification', processed: result.processed, at: new Date().toISOString() })
  res.json({ success: true, message: `Classified ${result.processed} delayed order(s)`, ...result })
})

export const retryOrderDispatch = asyncHandler(async (req, res) => {
  const result = await retryDispatch(req.params.orderId, { resetExhausted: Boolean(req.body.force), delay: 0 })
  res.json({ success: true, message: 'Dispatch job queued', ...result })
})

export const getAdminSettings = asyncHandler(async (_req, res) => {
  res.json({
    success: true,
    settings: {
      environment: env.NODE_ENV,
      currency: env.CURRENCY,
      taxRate: env.DEFAULT_TAX_RATE,
      dispatch: {
        radiusKm: env.DISPATCH_RADIUS_KM,
        maxAttempts: env.DISPATCH_MAX_ATTEMPTS,
        retryBaseMs: env.DISPATCH_RETRY_BASE_MS,
        retryMaxMs: env.DISPATCH_RETRY_MAX_MS,
        offerExpirySeconds: env.OFFER_EXPIRY_SECONDS,
        workerConcurrency: env.DISPATCH_WORKER_CONCURRENCY,
        averageRiderSpeedKmh: env.AVERAGE_RIDER_SPEED_KMH,
        restaurantPrepMinutes: env.RESTAURANT_PREP_MINUTES,
      },
      riders: {
        silenceSeconds: env.RIDER_SILENCE_SECONDS,
        offlineSweepIntervalMs: env.OFFLINE_SWEEP_INTERVAL_MS,
        defaultCapacity: env.RIDER_CAPACITY_DEFAULT,
      },
      payments: {
        provider: 'mock',
        webhookSecretConfigured: Boolean(env.WEBHOOK_SECRET),
        webhookToleranceSeconds: env.WEBHOOK_TOLERANCE_SECONDS,
      },
      ai: {
        provider: 'gemini',
        model: env.GEMINI_MODEL,
        configured: isGeminiConfigured(),
      },
      evaluationActorsEnabled: env.ENABLE_EVAL_ACTORS,
    },
  })
})

/** GET /api/public/stats — real counts from MongoDB for the landing page. */
export const getPublicStats = asyncHandler(async (_req, res) => {
  const now = new Date()
  const todayStart = istStartOfDay(now)
  const [deliveredOrders, totalOrders, riders, restaurants, customers, avgRows, ordersToday] = await Promise.all([
    Order.countDocuments({ status: ORDER_STATUS.DELIVERED }),
    Order.countDocuments(),
    Rider.find().select('availability lastLocationUpdate activeOrders capacity').lean(),
    Restaurant.countDocuments({ isAvailable: true }),
    User.countDocuments({ role: ROLES.CUSTOMER }),
    Order.aggregate([
      { $match: { status: ORDER_STATUS.DELIVERED, deliveredAt: { $ne: null } } },
      { $group: { _id: null, avgMinutes: { $avg: { $divide: [{ $subtract: ['$deliveredAt', '$createdAt'] }, 60000] } } } },
    ]),
    Order.countDocuments({ createdAt: { $gte: todayStart } }),
  ])
  const activeRiders = riders.filter((r) => r.availability === 'online' && isRiderFresh(r)).length
  res.json({
    success: true,
    stats: {
      deliveredOrders,
      totalOrders,
      activeRiders,
      totalRiders: riders.length,
      partnerRestaurants: restaurants,
      customers,
      ordersToday,
      averageDeliveryTimeMinutes: avgRows[0]?.avgMinutes ? Math.round(avgRows[0].avgMinutes * 10) / 10 : null,
      city: 'Coimbatore',
      citiesServed: 1,
      updatedAt: now.toISOString(),
    },
  })
})
