import { fromGeoPoint } from './geo.js'

/** Mongoose populate chain shared by order endpoints. IDs stay as strings; nested views are added too. */
export function populateOrderQuery(query) {
  return query
    .populate('restaurantId', 'name address location image cuisine rating phone prepTimeMinutes')
    .populate({
      path: 'riderId',
      select: 'userId currentLocation availability capacity activeOrders totalDeliveries lastLocationUpdate vehicle',
      populate: { path: 'userId', select: 'name phone' },
    })
    .populate('customerId', 'name email phone')
}

function refId(value) {
  if (!value) return null
  if (typeof value === 'object' && value._id) return String(value._id)
  if (typeof value === 'object' && value.id) return String(value.id)
  return String(value)
}

/** Shape a populated lean order: stable string IDs plus restaurant/rider/customer views. */
export function shapeOrder(doc) {
  if (!doc) return null
  const raw = { ...doc }
  const restaurant = raw.restaurantId && typeof raw.restaurantId === 'object' ? raw.restaurantId : null
  const rider = raw.riderId && typeof raw.riderId === 'object' ? raw.riderId : null
  const customer = raw.customerId && typeof raw.customerId === 'object' ? raw.customerId : null

  const shaped = {
    ...raw,
    id: String(raw._id || raw.id),
    restaurantId: refId(raw.restaurantId),
    riderId: refId(raw.riderId),
    customerId: refId(raw.customerId),
    deliveryLocation: fromGeoPoint(raw.deliveryLocation),
    restaurant: restaurant
      ? {
          id: String(restaurant._id || restaurant.id),
          name: restaurant.name,
          address: restaurant.address,
          location: fromGeoPoint(restaurant.location),
          image: restaurant.image,
          cuisine: restaurant.cuisine,
          rating: restaurant.rating,
          phone: restaurant.phone,
          prepTimeMinutes: restaurant.prepTimeMinutes,
        }
      : null,
    rider: rider
      ? {
          id: String(rider._id || rider.id),
          userId: String(rider.userId?._id || rider.userId),
          name: rider.userId?.name || 'Tomato rider',
          phone: rider.userId?.phone || '',
          location: fromGeoPoint(rider.currentLocation),
          availability: rider.availability,
          capacity: rider.capacity,
          activeOrders: rider.activeOrders,
          totalDeliveries: rider.totalDeliveries,
          lastLocationUpdate: rider.lastLocationUpdate,
          vehicle: rider.vehicle,
        }
      : null,
    customer: customer
      ? {
          id: String(customer._id || customer.id),
          name: customer.name,
          email: customer.email,
          phone: customer.phone,
        }
      : null,
  }
  delete shaped._id
  delete shaped.__v
  return shaped
}

export function shapeOrders(docs) {
  return docs.map(shapeOrder)
}
