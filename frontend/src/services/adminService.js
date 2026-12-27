import api from './api'

export const adminService = {
  async analytics() {
    return (await api.get('/api/admin/analytics')).data
  },
  async liveDispatch() {
    return (await api.get('/api/admin/live-dispatch')).data
  },
  async customers(params = {}) {
    return (await api.get('/api/admin/customers', { params })).data
  },
  async toggleCustomer(id, isActive) {
    return (await api.patch(`/api/admin/customers/${id}/status`, { isActive })).data
  },
  async restaurants(params = {}) {
    return (await api.get('/api/admin/restaurants', { params })).data
  },
  async updateRestaurantStatus(id, payload) {
    return (await api.patch(`/api/admin/restaurants/${id}/status`, payload)).data
  },
  async riders(params = {}) {
    return (await api.get('/api/admin/riders', { params })).data
  },
  async updateRider(id, payload) {
    return (await api.patch(`/api/admin/riders/${id}`, payload)).data
  },
  async payments(params = {}) {
    return (await api.get('/api/admin/payments', { params })).data
  },
  async aiOperations() {
    return (await api.get('/api/admin/ai/operations')).data
  },
  async classifyDelays() {
    return (await api.post('/api/admin/ai/classify', {})).data
  },
  async retryDispatch(orderId, force = false) {
    return (await api.post(`/api/admin/dispatch/${orderId}/retry`, { force })).data
  },
  async settings() {
    return (await api.get('/api/admin/settings')).data
  },
}

export default adminService
