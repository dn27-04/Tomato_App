import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { roleHome } from '../utils/routes'

export default function RoleBasedRoute({ roles = [], role }) {
  const { user, loading } = useAuth()
  const allowed = role ? [role] : roles
  if (loading) return null
  if (!user) return <Navigate to="/login" replace />
  if (!allowed.includes(user.role)) return <Navigate to={roleHome(user.role)} replace />
  return <Outlet />
}
