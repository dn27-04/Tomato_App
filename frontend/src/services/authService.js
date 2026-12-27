import api from './api'

export const authService = {
  async register(payload) {
    return (await api.post('/api/auth/register', payload)).data
  },
  async login(email, password, role) {
    return (await api.post('/api/auth/login', { email, password, role })).data
  },
  async adminLogin(email, password) {
    return (await api.post('/api/auth/admin/login', { email, password })).data
  },
  async me() {
    return (await api.get('/api/auth/me')).data
  },
  async logout() {
    return (await api.post('/api/auth/logout')).data
  },
  async updateProfile(payload) {
    return (await api.patch('/api/auth/me', payload)).data
  },
  async changePassword(payload) {
    return (await api.patch('/api/auth/me/password', payload)).data
  },
  async publicStats() {
    return (await api.get('/api/public/stats')).data
  },
}

export default authService
