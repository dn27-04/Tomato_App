import api from './api'

export const riderService = {
  async me() {
    return (await api.get('/api/riders/me')).data
  },
  async setAvailability(availability, coords) {
    return (
      await api.patch('/api/riders/me/availability', {
        availability,
        ...(coords ? { latitude: coords.lat, longitude: coords.lng } : {}),
      })
    ).data
  },
  async pingLocation(riderId, coords, timestamp = new Date().toISOString()) {
    return (
      await api.post(`/api/riders/${riderId}/location`, {
        latitude: coords.lat,
        longitude: coords.lng,
        timestamp,
      })
    ).data
  },
  async offers(riderId) {
    return (await api.get(`/api/riders/${riderId}/offers`)).data
  },
  async acceptOffer(riderId, offerId) {
    return (await api.post(`/api/riders/${riderId}/offers/${offerId}/accept`)).data
  },
  async rejectOffer(riderId, offerId) {
    return (await api.post(`/api/riders/${riderId}/offers/${offerId}/reject`)).data
  },
  async activeDelivery() {
    return (await api.get('/api/riders/me/active-delivery')).data
  },
}

export default riderService
