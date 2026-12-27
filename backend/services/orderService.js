import mongoose from 'mongoose'
import Order from '../models/Order.js'
import Restaurant from '../models/Restaurant.js'
import Rider from '../models/Rider.js'
import Payment from '../models/Payment.js'
import RiderOffer from '../models/RiderOffer.js'
import { env } from '../config/env.js'
import { ApiError } from '../utils/ApiError.js'
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  OFFER_STATUS,
  LEGAL_TRANSITIONS,
} from '../utils/constants.js'
import { distanceKm, normalizeLocation, toGeoPoint } from '../utils/geo.js'
import { populateOrderQuery, shapeOrder } from '../utils/orderView.js'
import { buildTrackingSnapshot } from './etaService.js'
import { enqueueDispatch } from '../queues/dispatchQueue.js'
import { adminRoom, orderRoom, publishRealtime, restaurantRoom } from '../utils/realtime.js'

export async function getRestaurantForOwner(userId) {
  const restaurant = await Restaurant.findOne({ ownerId: userId })
  if (!restaurant) throw ApiError.notFound('Restaurant profile not found', 'RESTAURANT_NOT_FOUND')
  return restaurant
}

export async function getRiderForUser(userId) {
  const rider = await Rider.findOne({ userId })
  if (!rider) throw ApiError.notFound('Rider profile not found', 'RIDER_NOT_FOUND')
  return rider
}

export async function getHydratedOrder(orderId) {
  const doc = await populateOrderQuery(Order.findById(orderId)).lean({ virtuals: true })
  return shapeOrder(doc)
}

/**
 * Create an order. Prices are always resolved server-side from the restaurant
 * menu; client supplied totals are ignored. Duplicate Idempotency-Key values
 * return the original order instead of creating a second one.
 */
export async function createOrder({ customerId, idempotencyKey, payload }) {
  if (!idempotencyKey || !String(idempotencyKey).trim()) {
    throw ApiError.badRequest('Idempotency-Key header is required', 'IDEMPOTENCY_KEY_REQUIRED')
  }
  const key = String(idempotencyKey).trim().slice(0, 128)

  const existing = await Order.findOne({ customerId, idempotencyKey: key })
  if (existing) {
    return { order: await getHydratedOrder(existing._id), replayed: true }
  }

  const restaurant = await Restaurant.findById(payload.restaurantId)
  if (!restaurant) throw ApiError.notFound('Restaurant not found', 'RESTAURANT_NOT_FOUND')
  if (!restaurant.isAvailable) {
    throw ApiError.conflict('This restaurant is not accepting orders right now', 'RESTAURANT_CLOSED')
  }

  const deliveryLocation = normalizeLocation(payload.deliveryLocation)
  if (!deliveryLocation) {
    throw ApiError.badRequest('A valid deliveryLocation ({lat, lng}) is required', 'INVALID_DELIVERY_LOCATION')
  }
  const restaurantLocation = {
    lat: restaurant.location.coordinates[1],
    lng: restaurant.location.coordinates[0],
  }

  const menuById = new Map(restaurant.menu.map((item) => [String(item._id), item]))
  const items = payload.items.map((requested) => {
    const menuItem = menuById.get(String(requested.menuItemId))
    if (!menuItem) {
      throw ApiError.badRequest(
        `Menu item ${requested.menuItemId} does not belong to this restaurant`,
        'MENU_ITEM_NOT_FOUND',
      )
    }
    if (!menuItem.isAvailable) {
      throw ApiError.conflict(`${menuItem.name} is currently unavailable`, 'MENU_ITEM_UNAVAILABLE')
    }
    return {
      menuItemId: menuItem._id,
      name: menuItem.name,
      price: menuItem.price,
      quantity: requested.quantity,
      image: menuItem.image || '',
    }
  })

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const deliveryFee = restaurant.deliveryFee ?? 0
  const tax = Math.round(subtotal * env.DEFAULT_TAX_RATE * 100) / 100
  const total = Math.round((subtotal + deliveryFee + tax) * 100) / 100

  const straightLineKm = distanceKm(restaurantLocation, deliveryLocation)
  const prepMinutes = restaurant.prepTimeMinutes || env.RESTAURANT_PREP_MINUTES
  const etaMinutes =
    prepMinutes + (straightLineKm / env.AVERAGE_RIDER_SPEED_KMH) * 60 + 4
  const now = new Date()
  const estimatedDeliveryTime = new Date(now.getTime() + etaMinutes * 60 * 1000)

  let order
  try {
    order = await Order.create({
      customerId,
      restaurantId: restaurant._id,
      items,
      subtotal,
      deliveryFee,
      tax,
      total,
      currency: env.CURRENCY,
      status: ORDER_STATUS.PLACED,
      paymentStatus: PAYMENT_STATUS.PENDING,
      deliveryAddress: payload.deliveryAddress,
      deliveryLocation: toGeoPoint(deliveryLocation),
      estimatedDeliveryTime,
      idempotencyKey: key,
      timeline: [
        { status: ORDER_STATUS.PLACED, at: now, byRole: 'customer', byId: customerId, note: 'Order placed. Waiting for payment confirmation.' },
      ],
    })
  } catch (error) {
    if (error?.code === 11000) {
      const duplicate = await Order.findOne({ customerId, idempotencyKey: key })
      if (duplicate) return { order: await getHydratedOrder(duplicate._id), replayed: true }
    }
    throw error
  }

  await Payment.findOneAndUpdate(
    { orderId: order._id },
    {
      $setOnInsert: {
        orderId: order._id,
        amount: total,
        currency: env.CURRENCY,
        provider: 'mock',
        paymentStatus: PAYMENT_STATUS.PENDING,
      },
    },
    { upsert: true, new: true },
  ).catch((error) => console.error('[orders] could not create pending payment:', error.message))

  const hydrated = await getHydratedOrder(order._id)
  // Only newly created orders reach this point; idempotent replays return early above.
  await publishRealtime(restaurantRoom(hydrated.restaurantId), 'restaurant:order', {
    type: 'new_order',
    order: hydrated,
    at: now.toISOString(),
  })
  return { order: hydrated, replayed: false }
}

async function assertActorMayTransition({ order, targetStatus, actor }) {
  const isAdmin = actor.role === 'admin'
  let restaurant = null
  let rider = null
  if (actor.role === 'restaurant') restaurant = await Restaurant.findOne({ ownerId: actor._id }).select('_id')
  if (actor.role === 'rider') rider = await Rider.findOne({ userId: actor._id })

  const isOwnerRestaurant = Boolean(restaurant && String(restaurant._id) === String(order.restaurantId))
  const isOrderCustomer = String(order.customerId) === String(actor._id)
  const isAssignedRider = Boolean(rider && order.riderId && String(rider._id) === String(order.riderId))

  if (targetStatus === ORDER_STATUS.CANCELLED) {
    if (isAdmin) return { rider, restaurant }
    if (order.status === ORDER_STATUS.PLACED || order.status === ORDER_STATUS.ACCEPTED) {
      if (isOrderCustomer || isOwnerRestaurant) return { rider, restaurant }
    }
    if (order.status === ORDER_STATUS.READY && isOwnerRestaurant) return { rider, restaurant }
    if (order.status === ORDER_STATUS.PICKED_UP || order.status === ORDER_STATUS.DELIVERED) {
      throw ApiError.conflict('Orders cannot be cancelled after pickup or delivery', 'CANCELLATION_NOT_ALLOWED')
    }
    throw ApiError.forbidden('You are not allowed to cancel this order', 'ORDER_FORBIDDEN')
  }

  if (targetStatus === ORDER_STATUS.ACCEPTED) {
    if (isAdmin || isOwnerRestaurant) return { rider, restaurant }
    throw ApiError.forbidden('Only the restaurant can accept this order', 'ORDER_FORBIDDEN')
  }
  if (targetStatus === ORDER_STATUS.READY) {
    if (isAdmin || isOwnerRestaurant) return { rider, restaurant }
    throw ApiError.forbidden('Only the restaurant can mark an order ready', 'ORDER_FORBIDDEN')
  }
  if (targetStatus === ORDER_STATUS.PICKED_UP || targetStatus === ORDER_STATUS.DELIVERED) {
    if (isAdmin || isAssignedRider) return { rider, restaurant }
    if (actor.role === 'rider' && !order.riderId) {
      throw ApiError.conflict('No rider is assigned to this order yet', 'NO_RIDER_ASSIGNED')
    }
    throw ApiError.forbidden('Only the assigned rider can update this delivery', 'ORDER_FORBIDDEN')
  }
  return { rider, restaurant }
}

/**
 * Validate and atomically apply an order state transition.
 * Legal path: PLACED -> ACCEPTED -> READY -> PICKED_UP -> DELIVERED.
 * Cancellation rules are enforced in assertActorMayTransition.
 */
export async function transitionOrder({ orderId, targetStatus, actor, reason = '' }) {
  const order = await Order.findById(orderId)
  if (!order) throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND')

  const allowedTargets = LEGAL_TRANSITIONS[order.status] || []
  if (!allowedTargets.includes(targetStatus)) {
    throw ApiError.conflict(
      `Illegal order transition: ${order.status} -> ${targetStatus}`,
      'ILLEGAL_TRANSITION',
      { from: order.status, to: targetStatus, allowed: allowedTargets },
    )
  }

  const { rider } = await assertActorMayTransition({ order, targetStatus, actor })

  if (
    [ORDER_STATUS.ACCEPTED, ORDER_STATUS.READY, ORDER_STATUS.PICKED_UP, ORDER_STATUS.DELIVERED].includes(targetStatus) &&
    order.paymentStatus !== PAYMENT_STATUS.PAID
  ) {
    throw ApiError.conflict('Order payment has not been confirmed', 'PAYMENT_REQUIRED')
  }
  if (targetStatus === ORDER_STATUS.PICKED_UP && !order.riderId) {
    throw ApiError.conflict('No rider is assigned to this order yet', 'NO_RIDER_ASSIGNED')
  }

  const now = new Date()
  const set = { status: targetStatus }
  const filter = { _id: order._id, status: order.status }

  if (targetStatus === ORDER_STATUS.ACCEPTED) {
    set.acceptedAt = now
  } else if (targetStatus === ORDER_STATUS.READY) {
    set.readyAt = now
    set.dispatchStatus = 'waiting'
    filter.paymentStatus = PAYMENT_STATUS.PAID
  } else if (targetStatus === ORDER_STATUS.PICKED_UP) {
    set.pickedUpAt = now
    filter.riderId = order.riderId
  } else if (targetStatus === ORDER_STATUS.DELIVERED) {
    set.deliveredAt = now
    if (actor.role === 'rider' && rider) filter.riderId = rider._id
  } else if (targetStatus === ORDER_STATUS.CANCELLED) {
    set.cancelledAt = now
    set.cancellationReason = String(reason || '').trim().slice(0, 300) || 'Cancelled by ' + actor.role
    set.cancelledByRole = actor.role
    set.dispatchStatus = 'idle'
    if (order.paymentStatus === PAYMENT_STATUS.PAID) set.paymentStatus = PAYMENT_STATUS.REFUNDED
  }

  const timelineEntry = {
    status: targetStatus,
    at: now,
    byRole: actor.role,
    byId: actor._id,
    note:
      targetStatus === ORDER_STATUS.CANCELLED
        ? set.cancellationReason
        : targetStatus === ORDER_STATUS.ACCEPTED
          ? 'Payment confirmed. Restaurant accepted the order.'
          : `Order marked ${targetStatus}`,
  }

  const updated = await Order.findOneAndUpdate(
    filter,
    { $set: set, $push: { timeline: timelineEntry } },
    { new: true, runValidators: true },
  )
  if (!updated) {
    throw ApiError.conflict('Order changed while updating. Refresh and try again.', 'CONCURRENT_UPDATE')
  }

  // Side effects run after the atomic state change.
  if (targetStatus === ORDER_STATUS.READY) {
    await RiderOffer.updateMany(
      { orderId: order._id, status: OFFER_STATUS.PENDING },
      { $set: { status: OFFER_STATUS.CANCELLED, respondedAt: now, expiryReason: 'order_not_ready' } },
    )
    try {
      // Only enqueue here. The BullMQ worker performs all rider selection.
      await enqueueDispatch(order._id, { delay: 0, attempt: 0, reason: 'order_ready' })
    } catch (error) {
      // Reconciliation re-enqueues waiting READY orders when Redis recovers.
      console.error('[orders] dispatch enqueue failed; reconciliation will retry:', error.message)
    }
  }

  if (targetStatus === ORDER_STATUS.DELIVERED && order.riderId) {
    await Rider.updateOne(
      { _id: order.riderId, activeOrders: { $gt: 0 } },
      { $inc: { activeOrders: -1, totalDeliveries: 1 } },
    )
  }

  if (targetStatus === ORDER_STATUS.CANCELLED) {
    await RiderOffer.updateMany(
      { orderId: order._id, status: OFFER_STATUS.PENDING },
      { $set: { status: OFFER_STATUS.CANCELLED, respondedAt: now, expiryReason: 'order_cancelled' } },
    )
    if (order.riderId) {
      await Rider.updateOne(
        { _id: order.riderId, activeOrders: { $gt: 0 } },
        { $inc: { activeOrders: -1 } },
      )
    }
    if (order.paymentStatus === PAYMENT_STATUS.PAID) {
      await Payment.updateOne(
        { orderId: order._id },
        { $set: { paymentStatus: PAYMENT_STATUS.REFUNDED, refundedAt: now } },
      )
    }
  }

  const hydrated = await getHydratedOrder(order._id)
  const snapshot = await buildTrackingSnapshot(hydrated)
  await publishRealtime(orderRoom(hydrated.id), 'order:update', snapshot)
  await publishRealtime(restaurantRoom(hydrated.restaurantId), 'restaurant:order', {
    type: 'order_status_changed',
    from: order.status,
    to: targetStatus,
    order: hydrated,
    at: now.toISOString(),
  })
  await publishRealtime(adminRoom(), 'dispatch:update', {
    type: 'order_status_changed',
    orderId: hydrated.id,
    from: order.status,
    to: targetStatus,
    order: hydrated,
    at: now.toISOString(),
  })
  return hydrated
}
