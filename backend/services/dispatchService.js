import Order from '../models/Order.js'
import Restaurant from '../models/Restaurant.js'
import Rider from '../models/Rider.js'
import RiderOffer from '../models/RiderOffer.js'
import { env } from '../config/env.js'
import { ApiError } from '../utils/ApiError.js'
import { ORDER_STATUS, PAYMENT_STATUS, OFFER_STATUS } from '../utils/constants.js'
import { distanceKm, fromGeoPoint } from '../utils/geo.js'
import { estimateTravelMinutes } from '../utils/etaMath.js'
import { findNearbyRiders } from './locationService.js'
import { enqueueDispatch, enqueueOfferExpiry } from '../queues/dispatchQueue.js'
import { adminRoom, orderRoom, publishRealtime, riderRoom } from '../utils/realtime.js'
import { shapeOffer } from '../utils/offerView.js'
import { buildTrackingSnapshot } from './etaService.js'
import { populateOrderQuery, shapeOrder } from '../utils/orderView.js'

function retryDelay(attempt) {
  return Math.min(env.DISPATCH_RETRY_BASE_MS * 2 ** Math.max(0, attempt - 1), env.DISPATCH_RETRY_MAX_MS)
}

async function publishTracking(orderId, event = 'order:update') {
  const snapshot = await buildTrackingSnapshot(orderId)
  if (snapshot) await publishRealtime(orderRoom(snapshot.orderId), event, snapshot)
  return snapshot
}

/** Expire open offers whose deadline has passed. Safe to call repeatedly. */
export async function expireStaleOffers(orderId, now = new Date()) {
  const stale = await RiderOffer.find({
    orderId,
    status: OFFER_STATUS.PENDING,
    expiresAt: { $lte: now },
  }).select('_id riderId')
  if (!stale.length) return []
  const ids = stale.map((o) => o._id)
  await RiderOffer.updateMany(
    { _id: { $in: ids }, status: OFFER_STATUS.PENDING },
    { $set: { status: OFFER_STATUS.EXPIRED, respondedAt: now, expiryReason: 'timeout' } },
  )
  return stale
}

/**
 * Dispatch one order to the nearest eligible rider.
 * Idempotent: an order with an open offer or an assigned rider is skipped.
 */
export async function dispatchOrder(orderId, { attempt = 0 } = {}) {
  const now = new Date()
  const order = await Order.findById(orderId)
  if (!order) return { action: 'skipped', reason: 'order_not_found' }
  if (
    order.status !== ORDER_STATUS.READY ||
    order.paymentStatus !== PAYMENT_STATUS.PAID ||
    order.riderId
  ) {
    return { action: 'skipped', reason: 'not_dispatchable' }
  }

  // A duplicate job may find an already-open offer; never create a second one.
  const expired = await expireStaleOffers(orderId, now)
  for (const stale of expired) {
    await publishRealtime(riderRoom(stale.riderId), 'offer:expired', {
      offer_id: String(stale._id),
      order_id: String(orderId),
    })
  }
  const openOffer = await RiderOffer.findOne({
    orderId,
    status: OFFER_STATUS.PENDING,
    expiresAt: { $gt: now },
  })
  if (openOffer) return { action: 'already_offered', offerId: String(openOffer._id) }

  const restaurant = await Restaurant.findById(order.restaurantId)
  const restaurantLocation = fromGeoPoint(restaurant?.location)
  const deliveryLocation = fromGeoPoint(order.deliveryLocation)
  if (!restaurantLocation || !deliveryLocation) {
    await Order.updateOne({ _id: orderId, riderId: null }, { $set: { dispatchStatus: 'exhausted' } })
    return { action: 'exhausted', reason: 'missing_locations' }
  }

  const alreadyOffered = await RiderOffer.distinct('riderId', { orderId })
  const offeredSet = new Set(alreadyOffered.map(String))
  const nearby = await findNearbyRiders({
    lat: restaurantLocation.lat,
    lng: restaurantLocation.lng,
    radiusKm: env.DISPATCH_RADIUS_KM,
    now,
  })
  const eligible = nearby.filter(
    (rider) => !offeredSet.has(rider.id) && rider.availability === 'online' && rider.activeOrders < rider.capacity,
  )

  if (!eligible.length) {
    const nextAttempt = attempt + 1
    if (nextAttempt >= env.DISPATCH_MAX_ATTEMPTS) {
      await Order.updateOne(
        { _id: orderId, status: ORDER_STATUS.READY, riderId: null },
        { $set: { dispatchStatus: 'exhausted', dispatchAttempts: nextAttempt } },
      )
      await publishRealtime(adminRoom(), 'dispatch:update', {
        type: 'dispatch_exhausted',
        orderId: String(orderId),
        attempts: nextAttempt,
        at: new Date().toISOString(),
      })
      return { action: 'exhausted', attempts: nextAttempt }
    }
    const delay = retryDelay(nextAttempt)
    const nextRetryAt = new Date(Date.now() + delay)
    await Order.updateOne(
      { _id: orderId, status: ORDER_STATUS.READY, riderId: null },
      { $set: { dispatchStatus: 'waiting', dispatchAttempts: nextAttempt } },
    )
    await enqueueDispatch(orderId, { delay, attempt: nextAttempt, reason: 'no_rider_available' })
    await publishRealtime(adminRoom(), 'dispatch:update', {
      type: 'dispatch_waiting',
      orderId: String(orderId),
      attempt: nextAttempt,
      nextRetryAt: nextRetryAt.toISOString(),
      eligibleRiders: 0,
    })
    return { action: 'retry_scheduled', attempt: nextAttempt, delay }
  }

  const nearest = eligible[0]
  const pickupDistanceKm = nearest.distanceKm
  const deliveryDistanceKm = distanceKm(restaurantLocation, deliveryLocation)
  const etaMinutes = Math.max(1, Math.ceil(estimateTravelMinutes(pickupDistanceKm + deliveryDistanceKm) + 2))
  const expiresAt = new Date(Date.now() + env.OFFER_EXPIRY_SECONDS * 1000)

  let offer
  try {
    offer = await RiderOffer.create({
      riderId: nearest._id,
      orderId,
      status: OFFER_STATUS.PENDING,
      expiresAt,
      distanceKm: pickupDistanceKm,
      etaMinutes,
      attempt,
    })
  } catch (error) {
    if (error?.code === 11000) {
      // Another worker won the race. Either an offer is open, or this rider
      // was just offered this order by a concurrent job.
      const pending = await RiderOffer.findOne({ orderId, status: OFFER_STATUS.PENDING, expiresAt: { $gt: new Date() } })
      if (pending) return { action: 'already_offered', offerId: String(pending._id) }
      if (error.keyPattern?.riderId) {
        await enqueueDispatch(orderId, { delay: 250, attempt, reason: 'offer_race' })
      }
      return { action: 'skipped', reason: 'duplicate_offer' }
    }
    throw error
  }

  // Only keep the offer if the order is still READY, paid and unassigned.
  const marked = await Order.updateOne(
    { _id: orderId, status: ORDER_STATUS.READY, paymentStatus: PAYMENT_STATUS.PAID, riderId: null },
    { $set: { dispatchStatus: 'offered', dispatchAttempts: 0 } },
  )
  if (marked.modifiedCount === 0 && marked.matchedCount === 0) {
    await RiderOffer.updateOne(
      { _id: offer._id, status: OFFER_STATUS.PENDING },
      { $set: { status: OFFER_STATUS.CANCELLED, respondedAt: new Date(), expiryReason: 'order_not_dispatchable' } },
    )
    return { action: 'skipped', reason: 'order_changed' }
  }

  try {
    await enqueueOfferExpiry(offer._id, orderId, env.OFFER_EXPIRY_SECONDS * 1000)
  } catch (error) {
    // The timeout job can be recreated by reconciliation. Log and continue.
    console.error('[dispatch] could not schedule offer expiry:', error.message)
  }

  const offerPayload = await shapeOffer(offer)
  await publishRealtime(riderRoom(nearest._id), 'offer:new', offerPayload)
  await publishRealtime(adminRoom(), 'dispatch:update', {
    type: 'offer_created',
    orderId: String(orderId),
    riderId: String(nearest._id),
    offerId: String(offer._id),
    expiresAt: expiresAt.toISOString(),
    distanceKm: Number(pickupDistanceKm.toFixed(2)),
    etaMinutes,
    at: new Date().toISOString(),
  })
  return { action: 'offered', offerId: String(offer._id), riderId: String(nearest._id), expiresAt }
}

/** Worker handler for expire-offer. Expires one offer and moves to the next rider. */
export async function expireOffer(offerId) {
  const now = new Date()
  const offer = await RiderOffer.findOneAndUpdate(
    { _id: offerId, status: OFFER_STATUS.PENDING, expiresAt: { $lte: now } },
    { $set: { status: OFFER_STATUS.EXPIRED, respondedAt: now, expiryReason: 'timeout' } },
    { new: true },
  )
  if (!offer) {
    const fresh = await RiderOffer.findById(offerId)
    if (fresh?.status === OFFER_STATUS.PENDING && fresh.expiresAt > now) {
      // Job fired early (clock skew): reschedule for the remaining time.
      const remaining = fresh.expiresAt.getTime() - now.getTime()
      await enqueueOfferExpiry(offerId, fresh.orderId, remaining + 20)
    }
    return { action: 'noop' }
  }

  const order = await Order.findById(offer.orderId)
  let nextQueued = false
  if (
    order &&
    order.status === ORDER_STATUS.READY &&
    order.paymentStatus === PAYMENT_STATUS.PAID &&
    !order.riderId
  ) {
    await Order.updateOne(
      { _id: order._id, status: ORDER_STATUS.READY, riderId: null },
      { $set: { dispatchStatus: 'waiting' } },
    )
    await enqueueDispatch(order._id, { delay: 0, attempt: 0, reason: 'offer_expired' })
    nextQueued = true
  }
  await publishRealtime(riderRoom(offer.riderId), 'offer:expired', {
    offer_id: String(offer._id),
    order_id: String(offer.orderId),
  })
  await publishRealtime(adminRoom(), 'dispatch:update', {
    type: 'offer_expired',
    offerId: String(offer._id),
    orderId: String(offer.orderId),
    riderId: String(offer.riderId),
    nextQueued,
    at: now.toISOString(),
  })
  return { action: 'expired', nextQueued }
}

/**
 * Accept an offer. Concurrency guarantees:
 *  1. Rider capacity is reserved with an atomic conditional $inc.
 *  2. The order is claimed with a conditional update requiring riderId = null.
 *  3. The offer is flipped from pending to accepted only if still unexpired.
 * Any failed step is compensated, so an order can never hold two riders and a
 * rider can never exceed capacity.
 */
export async function acceptOffer({ rider, offerId }) {
  const now = new Date()
  const offer = await RiderOffer.findById(offerId)
  if (!offer) throw ApiError.notFound('Offer not found', 'OFFER_NOT_FOUND')
  if (String(offer.riderId) !== String(rider._id)) {
    throw ApiError.forbidden('This offer belongs to another rider', 'OFFER_FORBIDDEN')
  }

  if (offer.status === OFFER_STATUS.ACCEPTED) {
    const existing = await Order.findById(offer.orderId)
    if (existing && String(existing.riderId) === String(rider._id)) {
      const populated = await populateOrderQuery(Order.findById(existing._id)).lean({ virtuals: true })
      return { idempotent: true, offer: await shapeOffer(offer, now), order: shapeOrder(populated) }
    }
    throw ApiError.conflict('Offer was already accepted', 'OFFER_ALREADY_ACCEPTED')
  }
  if (offer.status === OFFER_STATUS.PENDING && offer.expiresAt <= now) {
    await RiderOffer.updateOne(
      { _id: offer._id, status: OFFER_STATUS.PENDING },
      { $set: { status: OFFER_STATUS.EXPIRED, respondedAt: now, expiryReason: 'expired_on_accept' } },
    )
    await enqueueDispatch(offer.orderId, { delay: 0, attempt: 0, reason: 'expired_on_accept' })
    throw ApiError.conflict('This offer has expired', 'OFFER_EXPIRED')
  }
  if (offer.status !== OFFER_STATUS.PENDING) {
    throw ApiError.conflict(`Offer is no longer active (${offer.status})`, 'OFFER_NOT_ACTIVE')
  }

  // Step 1: reserve capacity.
  const reserved = await Rider.findOneAndUpdate(
    {
      _id: rider._id,
      availability: 'online',
      $expr: { $lt: ['$activeOrders', '$capacity'] },
    },
    { $inc: { activeOrders: 1 } },
    { new: true },
  )
  if (!reserved) {
    const fresh = await Rider.findById(rider._id)
    if (!fresh) throw ApiError.notFound('Rider profile not found', 'RIDER_NOT_FOUND')
    if (fresh.availability !== 'online') {
      throw ApiError.conflict('Go online before accepting offers', 'RIDER_OFFLINE')
    }
    throw ApiError.conflict('You have reached your delivery capacity', 'RIDER_AT_CAPACITY')
  }

  // Step 2: claim the order. The riderId:null condition makes double assignment impossible.
  let order
  try {
    order = await Order.findOneAndUpdate(
      {
        _id: offer.orderId,
        status: ORDER_STATUS.READY,
        paymentStatus: PAYMENT_STATUS.PAID,
        $or: [{ riderId: null }, { riderId: { $exists: false } }],
      },
      {
        $set: {
          riderId: rider._id,
          assignedAt: now,
          dispatchStatus: 'assigned',
        },
        $push: {
          timeline: {
            status: 'RIDER_ASSIGNED',
            at: now,
            byRole: 'rider',
            byId: rider.userId?._id || rider.userId,
            note: 'Rider accepted the dispatch offer',
          },
        },
      },
      { new: true },
    )
  } catch (error) {
    await Rider.updateOne({ _id: rider._id, activeOrders: { $gt: 0 } }, { $inc: { activeOrders: -1 } })
    throw error
  }

  if (!order) {
    await Rider.updateOne({ _id: rider._id, activeOrders: { $gt: 0 } }, { $inc: { activeOrders: -1 } })
    const fresh = await Order.findById(offer.orderId)
    if (fresh?.riderId) {
      await RiderOffer.updateOne(
        { _id: offer._id, status: OFFER_STATUS.PENDING },
        { $set: { status: OFFER_STATUS.EXPIRED, respondedAt: new Date(), expiryReason: 'order_already_assigned' } },
      )
      throw ApiError.conflict('Another rider already accepted this order', 'ORDER_ALREADY_ASSIGNED')
    }
    if (fresh && fresh.status !== ORDER_STATUS.READY) {
      await RiderOffer.updateOne(
        { _id: offer._id, status: OFFER_STATUS.PENDING },
        { $set: { status: OFFER_STATUS.CANCELLED, respondedAt: new Date(), expiryReason: 'order_not_ready' } },
      )
      throw ApiError.conflict(`Order is ${fresh.status} and cannot be accepted`, 'ORDER_NOT_ASSIGNABLE')
    }
    throw ApiError.conflict('Order is no longer available for dispatch', 'ORDER_NOT_ASSIGNABLE')
  }

  // Step 3: accept the offer atomically. If the timeout won the race, roll back.
  const accepted = await RiderOffer.findOneAndUpdate(
    { _id: offer._id, riderId: rider._id, status: OFFER_STATUS.PENDING, expiresAt: { $gt: new Date() } },
    { $set: { status: OFFER_STATUS.ACCEPTED, acceptedAt: new Date(), respondedAt: new Date() } },
    { new: true },
  )
  if (!accepted) {
    await Order.updateOne(
      { _id: order._id, riderId: rider._id, status: ORDER_STATUS.READY },
      { $set: { riderId: null, assignedAt: null, dispatchStatus: 'waiting' } },
    )
    await Rider.updateOne({ _id: rider._id, activeOrders: { $gt: 0 } }, { $inc: { activeOrders: -1 } })
    await RiderOffer.updateOne(
      { _id: offer._id, status: OFFER_STATUS.PENDING },
      { $set: { status: OFFER_STATUS.EXPIRED, respondedAt: new Date(), expiryReason: 'timeout' } },
    )
    await enqueueDispatch(offer.orderId, { delay: 0, attempt: 0, reason: 'accept_lost_race' })
    throw ApiError.conflict('This offer has expired', 'OFFER_EXPIRED')
  }

  const offerPayload = await shapeOffer(accepted, new Date())
  await publishRealtime(riderRoom(rider._id), 'offer:accepted', offerPayload)
  const snapshot = await publishTracking(order._id, 'order:update')
  await publishRealtime(adminRoom(), 'dispatch:update', {
    type: 'offer_accepted',
    orderId: String(order._id),
    riderId: String(rider._id),
    offerId: String(accepted._id),
    order: snapshot,
    at: new Date().toISOString(),
  })

  return { idempotent: false, offer: offerPayload, order: snapshot?.order || null }
}

export async function rejectOffer({ rider, offerId }) {
  const now = new Date()
  const offer = await RiderOffer.findById(offerId)
  if (!offer) throw ApiError.notFound('Offer not found', 'OFFER_NOT_FOUND')
  if (String(offer.riderId) !== String(rider._id)) {
    throw ApiError.forbidden('This offer belongs to another rider', 'OFFER_FORBIDDEN')
  }
  if (offer.status !== OFFER_STATUS.PENDING) {
    throw ApiError.conflict('Offer is no longer active', 'OFFER_NOT_ACTIVE')
  }
  if (offer.expiresAt <= now) {
    await expireOffer(offerId)
    throw ApiError.conflict('This offer has expired', 'OFFER_EXPIRED')
  }
  const rejected = await RiderOffer.findOneAndUpdate(
    { _id: offerId, riderId: rider._id, status: OFFER_STATUS.PENDING, expiresAt: { $gt: now } },
    { $set: { status: OFFER_STATUS.REJECTED, respondedAt: now } },
    { new: true },
  )
  if (!rejected) throw ApiError.conflict('Offer is no longer active', 'OFFER_NOT_ACTIVE')

  await Order.updateOne(
    { _id: offer.orderId, status: ORDER_STATUS.READY, riderId: null },
    { $set: { dispatchStatus: 'waiting' } },
  )
  await enqueueDispatch(offer.orderId, { delay: 0, attempt: 0, reason: 'offer_rejected' })
  await publishRealtime(adminRoom(), 'dispatch:update', {
    type: 'offer_rejected',
    offerId: String(offer._id),
    orderId: String(offer.orderId),
    riderId: String(rider._id),
    at: now.toISOString(),
  })
  return { rejected: true, offer_id: String(rejected._id), order_id: String(rejected.orderId) }
}

/** Re-enqueue an order that is READY, paid and unassigned. Used by admin retry + reconciliation. */
export async function retryDispatch(orderId, { resetExhausted = false, delay = 0 } = {}) {
  const order = await Order.findById(orderId)
  if (!order) throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND')
  if (![ORDER_STATUS.READY, ORDER_STATUS.ACCEPTED].includes(order.status) || order.paymentStatus !== PAYMENT_STATUS.PAID) {
    throw ApiError.conflict('Only paid, preparing/ready orders can be dispatched', 'ORDER_NOT_DISPATCHABLE')
  }
  if (order.status === ORDER_STATUS.ACCEPTED || order.status === ORDER_STATUS.PLACED) {
    throw ApiError.conflict('Order must be READY before dispatch', 'ORDER_NOT_READY')
  }
  if (order.riderId) throw ApiError.conflict('Order already has an assigned rider', 'ORDER_ALREADY_ASSIGNED')
  if (order.dispatchStatus === 'exhausted' && !resetExhausted) {
    throw ApiError.conflict('Dispatch retries are exhausted. Use force=true to reset.', 'DISPATCH_EXHAUSTED')
  }
  await Order.updateOne(
    { _id: orderId, status: ORDER_STATUS.READY, riderId: null },
    { $set: { dispatchStatus: 'waiting', ...(resetExhausted ? { dispatchAttempts: 0 } : {}) } },
  )
  await enqueueDispatch(orderId, { delay, attempt: 0, reason: resetExhausted ? 'manual_retry' : 'reconcile' })
  return { queued: true, orderId: String(orderId) }
}

/** Recreate expiry jobs and dispatch jobs after a worker restart/outage. */
export async function reconcileDispatches() {
  const now = new Date()
  let expiryScheduled = 0
  let dispatchesQueued = 0

  const openOffers = await RiderOffer.find({ status: OFFER_STATUS.PENDING }).select('_id orderId expiresAt')
  for (const offer of openOffers) {
    const remaining = offer.expiresAt.getTime() - now.getTime()
    if (remaining <= 0) {
      await expireOffer(offer._id)
    } else {
      try {
        await enqueueOfferExpiry(offer._id, offer.orderId, remaining + 25)
        expiryScheduled += 1
      } catch (error) {
        console.error('[reconcile] expiry enqueue failed:', error.message)
      }
    }
  }

  const waitingOrders = await Order.find({
    status: ORDER_STATUS.READY,
    paymentStatus: PAYMENT_STATUS.PAID,
    riderId: null,
    dispatchStatus: { $in: ['idle', 'waiting'] },
  })
    .select('_id updatedAt dispatchAttempts')
    .limit(200)
  for (const order of waitingOrders) {
    // Leave freshly queued orders alone unless they have been idle for 15s.
    if (now.getTime() - new Date(order.updatedAt).getTime() < 15000) continue
    const hasPending = await RiderOffer.exists({ orderId: order._id, status: OFFER_STATUS.PENDING })
    if (hasPending) continue
    try {
      await enqueueDispatch(order._id, { delay: 0, attempt: order.dispatchAttempts || 0, reason: 'reconcile' })
      dispatchesQueued += 1
    } catch (error) {
      console.error('[reconcile] dispatch enqueue failed:', error.message)
    }
  }
  return { expiryScheduled, dispatchesQueued }
}
