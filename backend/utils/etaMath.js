import { env } from '../config/env.js'

/** Pure travel-time helper shared by ETA and offer views. Speed is configurable. */
export function estimateTravelMinutes(distanceKm, speedKmh = env.AVERAGE_RIDER_SPEED_KMH) {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return 0
  return (distanceKm / speedKmh) * 60
}
