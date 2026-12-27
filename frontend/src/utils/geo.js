export function toLatLng(point) {
  if (!point) return null
  if (Array.isArray(point) && point.length >= 2) {
    const lat = Number(point[1])
    const lng = Number(point[0])
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null
  }
  if (Array.isArray(point.coordinates) && point.coordinates.length >= 2) {
    const lng = Number(point.coordinates[0])
    const lat = Number(point.coordinates[1])
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null
  }
  const lat = Number(point.lat ?? point.latitude)
  const lng = Number(point.lng ?? point.longitude)
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null
}

export function haversineKm(a, b) {
  if (!a || !b) return 0
  const R = 6371.0088
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function directionsUrl(from, to, mode = 'driving') {
  const origin = from ? `${from.lat},${from.lng}` : ''
  const destination = to ? `${to.lat},${to.lng}` : ''
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&travelmode=${mode}`
}

export function getCurrentPosition(options = {}) {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('This browser does not support location access.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy }),
      (error) => {
        const messages = {
          1: 'Location permission was denied. Allow location access to go online and receive orders.',
          2: 'Your current location is unavailable. Move to an open area and try again.',
          3: 'Getting your location timed out. Please try again.',
        }
        reject(new Error(messages[error.code] || 'Could not read your location.'))
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 3000, ...options },
    )
  })
}
