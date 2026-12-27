import Order from '../models/Order.js'
import Restaurant from '../models/Restaurant.js'
import { fromGeoPoint, distanceKm } from './geo.js'
import { estimateTravelMinutes } from './etaMath.js'

/** Public offer representation shared by REST responses and Socket.IO notifications. */
export async function shapeOffer(offerInput, now = new Date()) {
  const offer = typeof offerInput.toObject === 'function' ? offerInput.toObject() : { ...offerInput }
  let order = offer.orderId && typeof offer.orderId === 'object' && offer.orderId.items ? offer.orderId : null
  if (!order) order = await Order.findById(offer.orderId).lean()
  const restaurantDoc = order ? await Restaurant.findById(order.restaurantId).lean() : null
  const riderId = String(offer.riderId?._id || offer.riderId)
  const orderId = String(order?._id || offer.orderId)
  const restaurantLocation = fromGeoPoint(restaurantDoc?.location)
  const deliveryLocation = order ? fromGeoPoint(order.deliveryLocation) : null
  const pickupDistanceKm = offer.distanceKm || 0
  const deliveryDistanceKm =
    restaurantLocation && deliveryLocation ? distanceKm(restaurantLocation, deliveryLocation) : 0
  const expiresAt = new Date(offer.expiresAt)
  const secondsRemaining = Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000))
  const etaMinutes =
    offer.etaMinutes ||
    Math.max(1, Math.ceil(estimateTravelMinutes(pickupDistanceKm + deliveryDistanceKm) + 2))

  return {
    id: String(offer._id || offer.id),
    offer_id: String(offer._id || offer.id),
    order_id: orderId,
    status: offer.status,
    offerStatus: offer.status,
    riderId,
    expiresAt: expiresAt.toISOString(),
    secondsRemaining,
    acceptedAt: offer.acceptedAt || null,
    respondedAt: offer.respondedAt || null,
    createdAt: offer.createdAt || null,
    attempt: offer.attempt || 0,
    distance: Number(pickupDistanceKm.toFixed(2)),
    distanceKm: Number(pickupDistanceKm.toFixed(2)),
    pickupDistanceKm: Number(pickupDistanceKm.toFixed(2)),
    deliveryDistanceKm: Number(deliveryDistanceKm.toFixed(2)),
    totalDistanceKm: Number((pickupDistanceKm + deliveryDistanceKm).toFixed(2)),
    etaMinutes,
    estimatedDeliveryDurationMinutes: etaMinutes,
    orderTotal: order?.total ?? 0,
    currency: order?.currency || 'INR',
    itemCount: order?.items?.reduce((sum, item) => sum + item.quantity, 0) || 0,
    items: (order?.items || []).map((item) => ({
      name: item.name,
      quantity: item.quantity,
      price: item.price,
    })),
    restaurant: restaurantDoc
      ? {
          id: String(restaurantDoc._id),
          name: restaurantDoc.name,
          address: restaurantDoc.address,
          location: restaurantLocation,
          image: restaurantDoc.image,
          phone: restaurantDoc.phone,
        }
      : null,
    restaurantLocation,
    pickupLocation: restaurantLocation,
    deliveryAddress: order?.deliveryAddress || '',
    deliveryLocation,
    destination: {
      address: order?.deliveryAddress || '',
      location: deliveryLocation,
    },
  }
}
