import Rider from '../models/Rider.js'
import Order from '../models/Order.js'
import RiderOffer from '../models/RiderOffer.js'
import { ApiError, asyncHandler } from '../utils/ApiError.js'
import { fromGeoPoint, normalizeLocation, toGeoPoint } from '../utils/geo.js'
import { ORDER_STATUS, OFFER_STATUS, PAYMENT_STATUS, ROLES } from '../utils/constants.js'
import { isRiderFresh } from '../services/locationService.js'
import { acceptOffer, rejectOffer } from '../services/dispatchService.js'
import { updateRiderLocation as persistLocation } from '../services/locationService.js'
import { buildTrackingSnapshot } from '../services/etaService.js'
import { populateOrderQuery, shapeOrders } from '../utils/orderView.js'
import { shapeOffer } from '../utils/offerView.js'
import { adminRoom, orderRoom, publishRealtime, riderRoom } from '../utils/realtime.js'
import { istStartOfDay } from './restaurantController.js'

function effectiveStatus(rider) {
  if (rider.availability !== 'online' || !isRiderFresh(rider)) return 'offline'
  if (rider.activeOrders >= rider.capacity) return 'busy'
  if (rider.activeOrders > 0) return 'busy'
  return 'available'
}

function shapeRider(riderDoc, stats = null) {
  const raw = typeof riderDoc.toObject === 'function' ? riderDoc.toObject({ virtuals: true }) : { ...riderDoc }
  return {
    ...raw,
    id: String(raw._id || raw.id),
    userId: raw.userId?._id ? { id: String(raw.userId._id), name: raw.userId.name, email: raw.userId.email, phone: raw.userId.phone } : String(raw.userId),
    currentLocation: fromGeoPoint(raw.currentLocation),
    location: fromGeoPoint(raw.currentLocation),
    effectiveStatus: effectiveStatus(raw),
    isStale: !isRiderFresh(raw),
    availableCapacity: Math.max(0, raw.capacity - raw.activeOrders),
    ...(stats ? { stats } : {}),
    _id: undefined,
    __v: undefined,
  }
}

async function getOwnRider(req, { allowAdmin = false } = {}) {
  const rider = await Rider.findById(req.params.id).populate('userId', 'name email phone isActive')
  if (!rider) throw ApiError.notFound('Rider not found', 'RIDER_NOT_FOUND')
  if (req.user.role === ROLES.ADMIN && allowAdmin) return rider
  if (String(rider.userId?._id || rider.userId) !== String(req.user._id)) {
    throw ApiError.forbidden('You can only access your own rider profile', 'RIDER_FORBIDDEN')
  }
  return rider
}

export const getMyRider = asyncHandler(async (req, res) => {
  let rider = await Rider.findOne({ userId: req.user._id }).populate('userId', 'name email phone')
  if (!rider) {
    rider = await Rider.create({ userId: req.user._id, availability: 'offline' })
    rider = await Rider.findById(rider._id).populate('userId', 'name email phone')
  }
  const todayStart = istStartOfDay()
  const todayDeliveries = await Order.countDocuments({
    riderId: rider._id,
    status: ORDER_STATUS.DELIVERED,
    deliveredAt: { $gte: todayStart },
  })
  const stats = {
    todayDeliveries,
    completedDeliveries: rider.totalDeliveries,
    activeDeliveries: rider.activeOrders,
    availableCapacity: Math.max(0, rider.capacity - rider.activeOrders),
    capacity: rider.capacity,
    totalOffers: await RiderOffer.countDocuments({ riderId: rider._id }),
  }
  const pendingOffers = await RiderOffer.countDocuments({
    riderId: rider._id,
    status: OFFER_STATUS.PENDING,
    expiresAt: { $gt: new Date() },
  })
  stats.pendingOffers = pendingOffers
  res.json({ success: true, rider: shapeRider(rider, stats), stats })
})

export const setAvailability = asyncHandler(async (req, res) => {
  const rider = await Rider.findOne({ userId: req.user._id }).populate('userId', 'name email phone')
  if (!rider) throw ApiError.notFound('Rider profile not found', 'RIDER_NOT_FOUND')
  const { availability, latitude, longitude } = req.body

  if (availability === 'online') {
    const provided = normalizeLocation({ lat: latitude, lng: longitude })
    if (latitude !== undefined || longitude !== undefined) {
      if (!provided) throw ApiError.badRequest('Invalid coordinates', 'INVALID_COORDINATES')
      rider.currentLocation = toGeoPoint(provided)
      rider.lastLocationUpdate = new Date()
    } else if (!isRiderFresh(rider)) {
      throw ApiError.badRequest(
        'Share your current location before going online',
        'LOCATION_REQUIRED',
      )
    }
    rider.availability = 'online'
  } else {
    rider.availability = 'offline'
  }
  await rider.save()
  await publishRealtime(adminRoom(), 'dispatch:update', {
    type: 'rider_availability',
    riderId: String(rider._id),
    availability: rider.availability,
    location: fromGeoPoint(rider.currentLocation),
    at: new Date().toISOString(),
  })
  res.json({ success: true, message: `You are now ${rider.availability}`, rider: shapeRider(rider) })
})

/** POST /api/riders/:id/location — called every 5 seconds by the rider dashboard. */
export const updateRiderLocation = asyncHandler(async (req, res) => {
  const rider = await getOwnRider(req, { allowAdmin: true })
  const { rider: updated, receivedAt, location } = await persistLocation({
    rider,
    latitude: req.body.latitude,
    longitude: req.body.longitude,
    timestamp: req.body.timestamp,
  })

  // Push the new position to every active order's tracking room.
  const activeOrders = await Order.find({
    riderId: rider._id,
    status: { $in: [ORDER_STATUS.READY, ORDER_STATUS.PICKED_UP] },
  })
    .select('_id')
    .lean()
  await Promise.all(
    activeOrders.map(async (order) => {
      const snapshot = await buildTrackingSnapshot(order._id)
      if (snapshot) {
        await publishRealtime(orderRoom(order._id), 'rider:location', {
          ...snapshot,
          riderLocation: location,
          riderLastLocationUpdate: receivedAt.toISOString(),
        })
      }
    }),
  )
  await publishRealtime(adminRoom(), 'dispatch:update', {
    type: 'rider_location',
    riderId: String(rider._id),
    location,
    lastLocationUpdate: receivedAt.toISOString(),
    activeOrders: activeOrders.map((o) => String(o._id)),
    at: receivedAt.toISOString(),
  })

  res.json({
    success: true,
    message: 'Location updated',
    riderId: String(rider._id),
    location: { latitude: location.lat, longitude: location.lng },
    lastLocationUpdate: updated.lastLocationUpdate,
    receivedAt,
    serverTime: receivedAt.toISOString(),
  })
})

/** GET /api/riders/:id/offers — pending, unexpired offers for this rider. */
export const getRiderOffers = asyncHandler(async (req, res) => {
  const rider = await getOwnRider(req, { allowAdmin: true })
  const now = new Date()
  const offers = await RiderOffer.find({
    riderId: rider._id,
    status: OFFER_STATUS.PENDING,
    expiresAt: { $gt: now },
  })
    .sort({ expiresAt: 1 })
    .lean()
  const shaped = await Promise.all(offers.map((offer) => shapeOffer(offer, now)))
  res.json({ success: true, offers: shaped, serverTime: now.toISOString() })
})

export const acceptRiderOffer = asyncHandler(async (req, res) => {
  const rider = await getOwnRider(req)
  const result = await acceptOffer({ rider, offerId: req.params.offerId })
  const order = result.order
  res.json({
    success: true,
    alreadyAccepted: result.idempotent,
    message: result.idempotent ? 'Offer was already accepted' : 'Offer accepted. Navigate to the restaurant for pickup.',
    id: order?.id,
    order_id: order?.id || String(req.params.offerId),
    offer_id: result.offer.id,
    status: order?.status,
    total: order?.total,
    order,
    offer: result.offer,
  })
})

export const rejectRiderOffer = asyncHandler(async (req, res) => {
  const rider = await getOwnRider(req)
  const result = await rejectOffer({ rider, offerId: req.params.offerId })
  res.json({ success: true, message: 'Offer rejected. It will be offered to another rider.', ...result })
})

export const getActiveDelivery = asyncHandler(async (req, res) => {
  const rider = await Rider.findOne({ userId: req.user._id }).select('_id')
  if (!rider) throw ApiError.notFound('Rider profile not found', 'RIDER_NOT_FOUND')
  const docs = await populateOrderQuery(
    Order.find({ riderId: rider._id, status: { $in: [ORDER_STATUS.READY, ORDER_STATUS.PICKED_UP] } }).sort({ assignedAt: -1 }),
  ).lean({ virtuals: true })
  res.json({ success: true, orders: shapeOrders(docs), riderId: String(rider._id) })
})

export { shapeRider, effectiveStatus, riderRoom, PAYMENT_STATUS }
