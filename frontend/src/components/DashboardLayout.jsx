import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { Globe2, Menu, Wifi, WifiOff } from 'lucide-react'
import Sidebar, { getPageTitle } from './Sidebar'
import ThemeToggle from './ThemeToggle'
import { useAuth } from '../hooks/useAuth'
import { useTracking } from '../hooks/useTracking'
import { useToast } from './Toast'
import riderService from '../services/riderService'
import { getCurrentPosition } from '../utils/geo'
import { initials } from '../utils/format'
import { ROLE_LABELS } from '../utils/routes'

/**
 * Sends a real browser location ping every 5 seconds while the rider is online.
 * It lives in the dashboard layout so navigation between rider pages never
 * interrupts location updates.
 */
function RiderLocationAgent() {
  const { user, profile } = useAuth()
  const toast = useToast()
  const lastErrorAt = useRef(0)
  const online = user?.role === 'rider' && profile?.availability === 'online' && Boolean(profile?.id)

  useEffect(() => {
    if (!online) return undefined
    let cancelled = false
    let inFlight = false
    const ping = async () => {
      if (inFlight) return
      inFlight = true
      try {
        const coords = await getCurrentPosition()
        if (cancelled) return
        const response = await riderService.pingLocation(profile.id, coords, new Date().toISOString())
        window.dispatchEvent(
          new CustomEvent('tomato:rider-location', {
            detail: { coords, response, at: Date.now() },
          }),
        )
      } catch (error) {
        if (cancelled) return
        window.dispatchEvent(new CustomEvent('tomato:rider-location-error', { detail: { message: error.message, at: Date.now() } }))
        if (Date.now() - lastErrorAt.current > 30000) {
          lastErrorAt.current = Date.now()
          toast.error(error.message || 'Location update failed.')
        }
      } finally {
        inFlight = false
      }
    }
    void ping()
    const timer = window.setInterval(ping, 5000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [online, profile?.id, toast])

  return null
}

export default function DashboardLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { user } = useAuth()
  const { connected } = useTracking()
  const location = useLocation()

  useEffect(() => {
    setSidebarOpen(false)
  }, [location.pathname])

  const role = user?.role || 'customer'
  const title = getPageTitle(location.pathname, role)

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-h-screen min-w-0 flex-col lg:pl-72">
        <header className="sticky top-0 z-40 flex h-[72px] items-center gap-3 border-b border-line bg-[var(--bg)]/85 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <button
            type="button"
            className="btn btn-secondary btn-icon lg:hidden"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation menu"
          >
            <Menu size={19} />
          </button>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">{ROLE_LABELS[role]} workspace</p>
            <h2 className="truncate font-display text-base font-bold text-main sm:text-lg">{title}</h2>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold sm:inline-flex ${
                connected
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
                  : 'border-line bg-[var(--surface)] text-muted'
              }`}
              title={connected ? 'Real-time updates connected' : 'Real-time updates reconnecting'}
            >
              {connected ? <Wifi size={13} /> : <WifiOff size={13} />}
              {connected ? 'Live' : 'Connecting'}
            </span>
            <Link to="/" className="btn btn-ghost btn-icon hidden sm:inline-flex" aria-label="Open public website" title="Public website">
              <Globe2 size={17} />
            </Link>
            <ThemeToggle />
            <div className="flex items-center gap-2 rounded-xl border border-line bg-[var(--surface)] py-1.5 pl-1.5 pr-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-navy-900 font-display text-xs font-bold text-white dark:bg-tomato-500">
                {initials(user?.name || 'T')}
              </span>
              <div className="hidden min-w-0 leading-tight md:block">
                <p className="max-w-[130px] truncate text-xs font-bold text-main">{user?.name}</p>
                <p className="text-[10px] text-muted">{ROLE_LABELS[role]}</p>
              </div>
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1520px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div key={location.pathname} className="page-enter">
            <Outlet />
          </div>
        </main>
      </div>
      <RiderLocationAgent />
    </div>
  )
}
