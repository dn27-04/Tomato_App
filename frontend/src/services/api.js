import axios from 'axios'

const rawBase = (import.meta.env.VITE_API_URL || '').trim().replace(/\/$/, '')
export const API_BASE_URL = rawBase
export const SOCKET_URL =
  (import.meta.env.VITE_SOCKET_URL || rawBase || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '')

export const api = axios.create({
  baseURL: rawBase,
  withCredentials: true,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const data = error.response?.data
    const normalized = new Error(
      data?.message ||
        (error.code === 'ECONNABORTED'
          ? 'The request timed out. Please try again.'
          : 'Cannot reach the Tomato server. Check your connection and try again.'),
    )
    normalized.status = error.response?.status
    normalized.code = data?.error?.code || error.code
    normalized.details = data?.error?.details
    normalized.isNetworkError = !error.response
    if (error.response?.status === 401 && ['TOKEN_EXPIRED', 'INVALID_TOKEN', 'UNAUTHORIZED'].includes(normalized.code)) {
      window.dispatchEvent(new CustomEvent('tomato:session-expired'))
    }
    return Promise.reject(normalized)
  },
)

export function unwrap(response) {
  return response.data
}

export default api
