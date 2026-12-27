import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import authService from '../services/authService'
import { ToastContext } from './ToastContext'

export const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const toast = useContext(ToastContext)

  const applySession = useCallback((data) => {
    setUser(data.user || null)
    setProfile(data.profile ?? null)
  }, [])

  const refreshProfile = useCallback(async () => {
    try {
      const data = await authService.me()
      applySession(data)
      return data
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        setUser(null)
        setProfile(null)
      }
      return null
    }
  }, [applySession])

  useEffect(() => {
    // No one-shot guard here: React StrictMode mounts, cleans up and mounts the
    // effect again in development. Each run owns its own `active` flag, so the
    // second run always settles `loading` even when the first request is ignored.
    let active = true
    ;(async () => {
      try {
        const data = await authService.me()
        if (active) applySession(data)
      } catch {
        if (active) {
          setUser(null)
          setProfile(null)
        }
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [applySession])

  useEffect(() => {
    const onExpired = () => {
      setUser((current) => {
        if (current) toast?.error('Your session expired. Please log in again.')
        return null
      })
      setProfile(null)
    }
    window.addEventListener('tomato:session-expired', onExpired)
    return () => window.removeEventListener('tomato:session-expired', onExpired)
  }, [toast])

  const login = useCallback(
    async (email, password, role) => {
      const data = await authService.login(email, password, role)
      applySession(data)
      return data
    },
    [applySession],
  )

  const adminLogin = useCallback(
    async (email, password) => {
      const data = await authService.adminLogin(email, password)
      applySession(data)
      return data
    },
    [applySession],
  )

  const register = useCallback(
    async (payload) => {
      const data = await authService.register(payload)
      applySession(data)
      return data
    },
    [applySession],
  )

  const logout = useCallback(async () => {
    try {
      await authService.logout()
    } catch {
      // The local session is cleared even if the network call fails.
    }
    setUser(null)
    setProfile(null)
  }, [])

  const value = useMemo(
    () => ({
      user,
      profile,
      setProfile,
      loading,
      isAuthenticated: Boolean(user),
      login,
      adminLogin,
      register,
      logout,
      refreshProfile,
    }),
    [user, profile, loading, login, adminLogin, register, logout, refreshProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export default AuthProvider
