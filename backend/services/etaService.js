import { env } from '../config/env.js'
import { distanceKm, fromGeoPoint } from '../utils/geo.js'
import { ORDER_STATUS, PAYMENT_STATUS, OFFER_STATUS } from '../utils/constants.js'
import { populateOrderQuery, shapeOrder } from '../utils/orderView.js'
import Order from '../models/Order.js'
import Restaurant from '../models/Restaurant.js'

export function travelMinutes(distance, speedKmh = env.AVERAGE_RIDER_SPEED_KMH) {
  if (!Number.isFinite(distance) || distance <= 0) return 0
  return (distance / speedKmh) * 60
}

export function calculateEstimatedDeliveryTime({
  restaurantLocation,
  deliveryLocation,
  prepMinutes = env.RESTAURANT_PREP_MINUTES,
  from = new Date(),
}) {
  const distance = distanceKm(restaurantLocation, deliveryLocation)
  const minutes = prepMinutes + travelMinutes(distance) + 4
  return { eta: new Date(from.getTime() + minutes * 60 * 1000), distanceKm: distance, minutes }
}

const PROGRESS = {
  [ORDER_STATUS.PLACED]: 8,
  [ORDER_STATUS.ACCEPTED]: 22,
  [ORDER_STATUS.READY]: 45,
  [ORDER_STATUS.PICKED_UP]: 72,
  [ORDER_STATUS.DELIVERED]: 100,
  [ORDER_STATUS.CANCELLED]: 0,
}

/**
 * Build the single source of truth for live tracking. ETA is always an estimate
 * based on straight-line distance and a configurable average rider speed.
 */
export async function buildTrackingSnapshot(orderInput) {
  let order = orderInput
  let shaped
  if (orderInput && typeof orderInput.toObject === 'function') {
    const populated = await populateOrderQuery(Order.findById(orderInput._id))
    shaped = shapeOrder(populated.toObject({ virtuals: true }))
    order = orderInput
  } else if (orderInput && orderInput.restaurant && 'restaurantId' in orderInput) {
    shaped = orderInput
    order = orderInput
  } else {
    const populated = await populateOrderQuery(Order.findById(orderInput._id || orderInput))
    if (!populated) return null
    shaped = shapeOrder(populated.toObject({ virtuals: true }))
    order = populated
  }

  let restaurant = shaped.restaurant
  if (!restaurant && shaped.restaurantId) {
    const doc = await Restaurant.findById(shaped.restaurantId)
    if (doc) {
      const plain = doc.toObject({ virtuals: true })
      restaurant = {
        id: String(plain._id),
        name: plain.name,
        address: plain.address,
        location: fromGeoPoint(plain.location),
        image: plain.image,
        cuisine: plain.cuisine,
        rating: plain.rating,
      }
    }
  }

  const restaurantLocation = restaurant?.location || null
  const customerLocation = shaped.deliveryLocation || null
  const riderLocation = shaped.rider?.location || null
  const status = shaped.status
  const hasRider = Boolean(shaped.rider)
  const now = new Date()

  let route = []
  let remainingDistanceKm = 0
  let etaMinutes = 0
  let estimatedArrival = shaped.estimatedDeliveryTime
  let leg = 'restaurant_to_customer'

  if (status === ORDER_STATUS.DELIVERED) {
    etaMinutes = 0
    estimatedArrival = shaped.deliveredAt || now
  } else if (status === ORDER_STATUS.CANCELLED) {
    etaMinutes = 0
    estimatedArrival = null
  } else {
    // Target is the customer. Before pickup, the route includes the restaurant.
    let start = restaurantLocation
    if (riderLocation && (status === ORDER_STATUS.READY || status === ORDER_STATUS.PICKED_UP)) {
      start = riderLocation
      leg = status === ORDER_STATUS.READY ? 'rider_to_restaurant_to_customer' : 'rider_to_customer'
      if (status === ORDER_STATUS.READY && restaurantLocation) {
        route = [riderLocation, restaurantLocation, customerLocation].filter(Boolean)
        const toRestaurant = distanceKm(riderLocation, restaurantLocation)
        const toCustomer = restaurantLocation && customerLocation ? distanceKm(restaurantLocation, customerLocation) : 0
        remainingDistanceKm = toRestaurant + toCustomer
        etaMinutes = Math.max(1, Math.ceil(travelMinutes(remainingDistanceKm) + 2))
      } else if (customerLocation) {
        route = [riderLocation, customerLocation]
        remainingDistanceKm = distanceKm(riderLocation, customerLocation)
        etaMinutes = Math.max(1, Math.ceil(travelMinutes(remainingDistanceKm) + 2))
      }
      estimatedArrival = new Date(now.getTime() + etaMinutes * 60 * 1000)
    } else {
      route = [restaurantLocation, customerLocation].filter(Boolean)
      if (restaurantLocation && customerLocation) {
        remainingDistanceKm = distanceKm(restaurantLocation, customerLocation)
      }
      const prepBuffer =
        status === ORDER_STATUS.PLACED || status === ORDER_STATUS.ACCEPTED ? Math.min(env.RESTAURANT_PREP_MINUTES, 12) : 0
      etaMinutes = Math.max(1, Math.ceil(travelMinutes(remainingDistanceKm) + prepBuffer))
      estimatedArrival = new Date(now.getTime() + etaMinutes * 60 * 1000)
    }
    // Delivered orders keep the historical estimate; active ones use the live ETA.
  }

  return {
    orderId: shaped.id,
    status,
    paymentStatus: shaped.paymentStatus,
    isActive: ![ORDER_STATUS.DELIVERED, ORDER_STATUS.CANCELLED].includes(status),
    progressPercent: status === ORDER_STATUS.CANCELLED ? 0 : PROGRESS[status] ?? 0,
    order: shaped,
    restaurant,
    restaurantLocation,
    customerLocation,
    rider: shaped.rider,
    riderId: shaped.riderId,
    riderLocation,
    riderLastLocationUpdate: shaped.rider?.lastLocationUpdate || null,
    route,
    leg,
    remainingDistanceKm: Number(remainingDistanceKm.toFixed(2)),
    etaMinutes,
    estimatedArrival,
    estimatedDeliveryTime: shaped.estimatedDeliveryTime,
    etaIsEstimate: true,
    etaNote: `Estimate only. Uses straight-line distance at an assumed ${env.AVERAGE_RIDER_SPEED_KMH} km/h and does not include live traffic.`,
    timeline: shaped.timeline || [],
    updatedAt: now.toISOString(),
  }
}

export async function calculateDeliveryEta(orderId) {
  const snapshot = await buildTrackingSnapshot(orderId)
  if (!snapshot) return null
  return {
    orderId: snapshot.orderId,
    status: snapshot.status,
    etaMinutes: snapshot.etaMinutes,
    estimatedArrival: snapshot.estimatedArrival,
    etaIsEstimate: true,
    etaNote: snapshot.etaNote,
    remainingDistanceKm: snapshot.remainingDistanceKm,
  }
}

export { ORDER_STATUS, PAYMENT_STATUS, OFFER_STATUS }
