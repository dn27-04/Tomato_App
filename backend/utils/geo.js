const EARTH_RADIUS_KM = 6371.0088

export function isValidCoordinate(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  )
}

/** Haversine distance in kilometres. */
export function distanceKm(a, b) {
  const lat1 = (a.lat * Math.PI) / 180
  const lat2 = (b.lat * Math.PI) / 180
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Accepts {lat,lng}, {latitude,longitude}, [lng,lat] or GeoJSON. Returns {lat,lng} or null. */
export function normalizeLocation(input) {
  if (!input) return null
  if (Array.isArray(input) && input.length === 2) {
    const lng = Number(input[0])
    const lat = Number(input[1])
    return isValidCoordinate(lat, lng) ? { lat, lng } : null
  }
  if (input.type === 'Point' && Array.isArray(input.coordinates)) {
    const lng = Number(input.coordinates[0])
    const lat = Number(input.coordinates[1])
    return isValidCoordinate(lat, lng) ? { lat, lng } : null
  }
  const lat = Number(input.lat ?? input.latitude)
  const lng = Number(input.lng ?? input.longitude ?? input.lon)
  return isValidCoordinate(lat, lng) ? { lat, lng } : null
}

export function toGeoPoint(location) {
  const normalized = normalizeLocation(location)
  if (!normalized) return null
  return { type: 'Point', coordinates: [normalized.lng, normalized.lat] }
}

export function fromGeoPoint(point) {
  if (!point) return null
  if (point.type === 'Point' && Array.isArray(point.coordinates)) {
    return { lat: point.coordinates[1], lng: point.coordinates[0] }
  }
  return normalizeLocation(point)
}

/** Small deterministic offset (km) around a centre; used by demo seeder and eval actors. */
export function randomNearby(center, maxKm = 2.5) {
  const radius = Math.sqrt(Math.random()) * maxKm
  const angle = Math.random() * Math.PI * 2
  const dLat = (radius / 111.32) * Math.cos(angle)
  const dLng = (radius / (111.32 * Math.cos((center.lat * Math.PI) / 180))) * Math.sin(angle)
  return { lat: center.lat + dLat, lng: center.lng + dLng }
}
