import Rider from '../models/Rider.js'
import { env } from '../config/env.js'
import { normalizeLocation, toGeoPoint } from '../utils/geo.js'
import { ApiError } from '../utils/ApiError.js'

export function silenceCutoff(now = new Date()) {
  return new Date(now.getTime() - env.RIDER_SILENCE_SECONDS * 1000)
}

/**
 * Store one rider location ping. Server receipt time drives offline detection;
 * a client timestamp is accepted but never allowed to extend the silence window.
 */
export async function updateRiderLocation({ rider, latitude, longitude, timestamp }) {
  const normalized = normalizeLocation({ lat: latitude, lng: longitude })
  if (!normalized) throw ApiError.badRequest('Invalid coordinates', 'INVALID_COORDINATES')
  if (timestamp !== undefined && timestamp !== null) {
    const parsed = new Date(timestamp)
    if (Number.isNaN(parsed.getTime())) {
      throw ApiError.badRequest('Invalid timestamp', 'INVALID_TIMESTAMP')
    }
  }
  const now = new Date()
  const updated = await Rider.findByIdAndUpdate(
    rider._id,
    {
      $set: {
        currentLocation: toGeoPoint(normalized),
        lastLocationUpdate: now,
      },
    },
    { new: true, runValidators: true },
  )
  return { rider: updated, receivedAt: now, location: normalized }
}

/** Mark riders offline when no ping arrived within RIDER_SILENCE_SECONDS. */
export async function sweepSilentRiders(now = new Date()) {
  const cutoff = silenceCutoff(now)
  const result = await Rider.updateMany(
    {
      availability: 'online',
      $or: [{ lastLocationUpdate: { $lt: cutoff } }, { lastLocationUpdate: null }],
    },
    { $set: { availability: 'offline' } },
  )
  return { modifiedCount: result.modifiedCount, cutoff }
}

/** Find online, recently-seen riders near a point, nearest first. Capacity is checked after. */
export async function findNearbyRiders({ lat, lng, radiusKm = env.DISPATCH_RADIUS_KM, now = new Date(), limit = 500 }) {
  const point = toGeoPoint({ lat, lng })
  if (!point) throw ApiError.badRequest('Invalid dispatch coordinates', 'INVALID_COORDINATES')
  const cutoff = silenceCutoff(now)
  const pipeline = [
    {
      $geoNear: {
        near: point,
        distanceField: 'distanceMeters',
        maxDistance: radiusKm * 1000,
        spherical: true,
        query: {
          availability: 'online',
          lastLocationUpdate: { $gte: cutoff },
        },
      },
    },
    {
      $addFields: {
        distanceKm: { $divide: ['$distanceMeters', 1000] },
      },
    },
    { $limit: limit },
    { $project: { distanceMeters: 0, __v: 0 } },
  ]
  const riders = await Rider.aggregate(pipeline)
  return riders.map((r) => ({
    ...r,
    id: String(r._id),
    hasCapacity: r.activeOrders < r.capacity,
  }))
}

export function isRiderFresh(rider, now = new Date()) {
  if (!rider?.lastLocationUpdate) return false
  return new Date(rider.lastLocationUpdate).getTime() >= silenceCutoff(now).getTime()
}

export function isRiderAvailable(rider, now = new Date()) {
  return rider.availability === 'online' && isRiderFresh(rider, now) && rider.activeOrders < rider.capacity
}
