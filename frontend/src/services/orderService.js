import api from './api'

function idempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export const orderService = {
  async list(params = {}) {
    return (await api.get('/api/orders', { params })).data
  },
  async get(id) {
    return (await api.get(`/api/orders/${id}`)).data
  },
  async place(payload, key = idempotencyKey()) {
    const response = await api.post('/api/orders', payload, { headers: { 'Idempotency-Key': key } })
    return response.data
  },
  newIdempotencyKey: idempotencyKey,
  async updateStatus(id, status, reason) {
    return (await api.post(`/api/orders/${id}/status`, { status, ...(reason ? { reason } : {}) })).data
  },
  async cancel(id, reason) {
    return (await api.post(`/api/orders/${id}/cancel`, { reason })).data
  },
  async track(id) {
    return (await api.get(`/api/orders/${id}/track`)).data
  },
  async restaurants(params = {}) {
    return (await api.get('/api/restaurants', { params })).data
  },
  async restaurant(id) {
    return (await api.get(`/api/restaurants/${id}`)).data
  },
  async popularItems(limit = 6) {
    return (await api.get('/api/restaurants/popular-items', { params: { limit } })).data
  },
  async myPayments(params = {}) {
    return (await api.get('/api/payments/my', { params })).data
  },
  async mockCheckout(orderId) {
    return (await api.post('/api/payments/mock-checkout', { orderId })).data
  },
  async askSupport(question, orderId) {
    return (await api.post('/api/support/ask', { question, ...(orderId ? { orderId } : {}) })).data
  },
}

export default orderService
