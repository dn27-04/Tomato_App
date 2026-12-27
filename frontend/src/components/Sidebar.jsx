import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  BarChart3,
  Bike,
  Building2,
  ClipboardList,
  CreditCard,
  History,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  MapPin,
  MessageSquare,
  Navigation,
  Radio,
  Settings,
  Sparkles,
  Store,
  User,
  Users,
  Utensils,
  Wallet,
  X,
} from 'lucide-react'
import Logo from './Logo'
import { useAuth } from '../hooks/useAuth'
import { initials } from '../utils/format'
import { ROLE_LABELS } from '../utils/routes'

export const NAV_BY_ROLE = {
  customer: [
    { label: 'Overview', to: '/customer', icon: LayoutDashboard, end: true },
    { label: 'Browse Restaurants', to: '/customer/restaurants', icon: Utensils },
    { label: 'My Orders', to: '/customer/orders', icon: ClipboardList },
    { label: 'Order Tracking', to: '/customer/tracking', icon: Navigation },
    { label: 'Payment History', to: '/customer/payments', icon: CreditCard },
    { label: 'AI Support', to: '/customer/support', icon: MessageSquare },
    { label: 'Profile', to: '/profile', icon: User },
  ],
  restaurant: [
    { label: 'Overview', to: '/restaurant', icon: LayoutDashboard, end: true },
    { label: 'Orders', to: '/restaurant/orders', icon: ClipboardList },
    { label: 'Menu Management', to: '/restaurant/menu', icon: Store },
    { label: 'Order History', to: '/restaurant/history', icon: History },
    { label: 'Analytics', to: '/restaurant/analytics', icon: BarChart3 },
    { label: 'Profile', to: '/profile', icon: User },
  ],
  rider: [
    { label: 'Overview', to: '/rider', icon: LayoutDashboard, end: true },
    { label: 'Available Offers', to: '/rider/offers', icon: Radio },
    { label: 'Active Delivery', to: '/rider/active', icon: Bike },
    { label: 'Delivery History', to: '/rider/history', icon: History },
    { label: 'Profile', to: '/profile', icon: User },
  ],
  admin: [
    { label: 'Overview', to: '/admin', icon: LayoutDashboard, end: true },
    { label: 'Live Dispatch', to: '/admin/live-dispatch', icon: Radio },
    { label: 'Orders', to: '/admin/orders', icon: ListOrdered },
    { label: 'Customers', to: '/admin/customers', icon: Users },
    { label: 'Restaurants', to: '/admin/restaurants', icon: Building2 },
    { label: 'Riders', to: '/admin/riders', icon: Bike },
    { label: 'Payments', to: '/admin/payments', icon: Wallet },
    { label: 'AI Operations', to: '/admin/ai-operations', icon: Sparkles },
    { label: 'Analytics', to: '/admin/analytics', icon: BarChart3 },
    { label: 'Settings', to: '/admin/settings', icon: Settings },
  ],
}

export function getPageTitle(pathname, role) {
  const items = NAV_BY_ROLE[role] || []
  const match = [...items]
    .sort((a, b) => b.to.length - a.to.length)
    .find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`))
  return match?.label || 'Dashboard'
}

export default function Sidebar({ open, onClose }) {
  const { user, profile, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const role = user?.role || 'customer'
  const navItems = NAV_BY_ROLE[role] || []
  const displayName = user?.name || 'Tomato user'

  const handleLogout = async () => {
    await logout()
    onClose?.()
    navigate('/')
  }

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-[60] cursor-default bg-navy-950/55 backdrop-blur-sm lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-[70] flex w-72 flex-col border-r border-line bg-[var(--surface)] transition-transform duration-300 ease-out lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-[72px] shrink-0 items-center justify-between border-b border-line px-5">
          <Logo to={role === 'admin' ? '/admin' : `/${role}`} />
          <button type="button" className="btn btn-ghost btn-icon lg:hidden" onClick={onClose} aria-label="Close sidebar">
            <X size={18} />
          </button>
        </div>

        <div className="px-4 pt-5">
          <p className="px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-muted">
            {ROLE_LABELS[role]} workspace
          </p>
        </div>
        <nav className="scroll-thin mt-2 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onClose}
                className={({ isActive }) =>
                  `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all duration-200 ${
                    isActive
                      ? 'bg-tomato-50 text-tomato-600 shadow-[inset_0_0_0_1px_rgba(229,57,53,0.12)] dark:bg-tomato-500/10 dark:text-tomato-300'
                      : 'text-muted hover:bg-[var(--surface-2)] hover:text-main'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`grid h-8 w-8 place-items-center rounded-lg transition ${
                        isActive ? 'bg-tomato-500 text-white shadow-glow' : 'bg-[var(--surface-2)] text-muted group-hover:text-main'
                      }`}
                    >
                      <Icon size={16} />
                    </span>
                    <span className="truncate">{item.label}</span>
                    {item.to === '/rider/offers' && profile?.stats?.pendingOffers > 0 && (
                      <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-tomato-500 px-1 text-[10px] font-bold text-white">
                        {profile.stats.pendingOffers}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            )
          })}
        </nav>

        <div className="shrink-0 border-t border-line p-4">
          <div className="flex items-center gap-3 rounded-2xl bg-[var(--surface-2)] p-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-navy-900 font-display text-sm font-bold text-white dark:bg-tomato-500">
              {initials(displayName)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-main">{displayName}</p>
              <p className="truncate text-[11px] text-muted">{user?.email}</p>
            </div>
          </div>
          <button type="button" onClick={handleLogout} className="btn btn-ghost mt-2 w-full justify-start text-sm">
            <LogOut size={16} /> Logout
          </button>
          <p className="mt-2 px-2 text-[10px] text-muted">
            {role === 'admin' ? `Current page: ${getPageTitle(location.pathname, role)}` : 'Tomato · Smarter delivery'}
          </p>
        </div>
      </aside>
    </>
  )
}
