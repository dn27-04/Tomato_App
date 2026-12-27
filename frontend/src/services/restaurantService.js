import api from './api'

export const restaurantService = {
  async me() {
    return (await api.get('/api/restaurants/me')).data
  },
  async updateMe(payload) {
    return (await api.patch('/api/restaurants/me', payload)).data
  },
  async analytics() {
    return (await api.get('/api/restaurants/me/analytics')).data
  },
  async addMenuItem(payload) {
    return (await api.post('/api/restaurants/me/menu', payload)).data
  },
  async updateMenuItem(itemId, payload) {
    return (await api.patch(`/api/restaurants/me/menu/${itemId}`, payload)).data
  },
  async deleteMenuItem(itemId) {
    return (await api.delete(`/api/restaurants/me/menu/${itemId}`)).data
  },
}

export default restaurantService
