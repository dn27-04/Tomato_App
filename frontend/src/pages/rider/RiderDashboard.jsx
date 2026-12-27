import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Bike,
  CheckCircle2,
  Clock3,
  Crosshair,
  IndianRupee,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
  Signal,
  Store,
  Timer,
  TrendingUp,
  Wifi,
  WifiOff,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import StatusBadge from '../../components/StatusBadge'
import Map from '../../components/Map'
import { CardsSkeleton, ErrorState, Skeleton } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import { useAuth } from '../../hooks/useAuth'
import { useTracking } from '../../hooks/useTracking'
import riderService from '../../services/riderService'
import { getCurrentPosition, toLatLng } from '../../utils/geo'
import { formatDateTime, formatTime, shortId, timeAgo } from '../../utils/format'

const DEFAULT_CENTER = { lat: 9.9252, lng: 78.1198 }

export default function RiderDashboard() {
  const { user, profile, refreshProfile } = useAuth()
  const toast = useToast()
  const { socket } = useTracking()
  const [rider, setRider] = useState(null)
  const [offers, setOffers] = useState([])
  const [activeOrders, setActiveOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toggling, setToggling] = useState(false)
  const [locating, setLocating] = useState(false)
  const [live, setLive] = useState(null)
  const [locError, setLocError] = useState('')
  const [tick, setTick] = useState(Date.now())
  const mountedRef = useRef(true)

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    try {
      const me = await riderService.me()
      if (!mountedRef.current) return
      setRider(me.rider)
      if (me.rider?.id) {
        const [offerRes, activeRes] = await Promise.all([
          riderService.offers(me.rider.id).catch(() => ({ offers: [] })),
          riderService.activeDelivery().catch(() => ({ orders: [] })),
        ])
        if (!mountedRef.current) return
        setOffers(offerRes.offers || [])
        setActiveOrders(activeRes.orders || [])
      }
      setError('')
    } catch (err) {
      if (!silent && mountedRef.current) setError(err.message || 'Could not load your rider overview.')
    } finally {
      if (!silent && mountedRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    void load()
    return () => {
      mountedRef.current = false
    }
  }, [load])

  // Receive live location pings from RiderLocationAgent (in the dashboard layout).
  useEffect(() => {
    const onLocation = (event) => {
      const { coords, response, at } = event.detail || {}
      if (!coords) return
      setLive({
        lat: coords.lat,
        lng: coords.lng,
        accuracy: coords.accuracy,
        at,
        lastLocationUpdate: response?.lastLocationUpdate || new Date(at).toISOString(),
      })
      setLocError('')
    }
    const onLocationError = (event) => setLocError(event.detail?.message || 'Location update failed.')
    window.addEventListener('tomato:rider-location', onLocation)
    window.addEventListener('tomato:rider-location-error', onLocationError)
    return () => {
      window.removeEventListener('tomato:rider-location', onLocation)
      window.removeEventListener('tomato:rider-location-error', onLocationError)
    }
  }, [])

  // One-second tick powers the offer countdown and relative timestamps.
  useEffect(() => {
    const timer = window.setInterval(() => setTick(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  // Keep stats, offers and server-side availability fresh.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load({ silent: true })
    }, 15000)
    return () => window.clearInterval(timer)
  }, [load])

  // If the backend marks the rider offline (60s of silence), stop the location agent.
  useEffect(() => {
    if (rider && profile && profile.availability === 'online' && rider.availability !== 'online') {
      void refreshProfile()
    }
  }, [rider, profile, refreshProfile])

  // Real-time offer notifications for this rider.
  useEffect(() => {
    if (!socket) return undefined
    const onOfferNew = (offer) => {
      const restaurantName = offer?.restaurant?.name || 'a nearby kitchen'
      toast.info(`New delivery offer from ${restaurantName}. Respond within 30 seconds.`)
      void load({ silent: true })
      void refreshProfile()
    }
    const onOfferExpired = () => {
      void load({ silent: true })
    }
    socket.on('offer:new', onOfferNew)
    socket.on('offer:expired', onOfferExpired)
    return () => {
      socket.off('offer:new', onOfferNew)
      socket.off('offer:expired', onOfferExpired)
    }
  }, [socket, toast, load, refreshProfile])

  const online = rider?.availability === 'online'
  const location = live
    ? { lat: live.lat, lng: live.lng }
    : toLatLng(rider?.currentLocation) || toLatLng(rider?.location)
  const lastPing = live?.lastLocationUpdate || rider?.lastLocationUpdate || null
  const stats = rider?.stats || {}

  const nearestOffer = useMemo(() => {
    return [...offers].sort((a, b) => new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime())[0] || null
  }, [offers])
  const nearestOfferSeconds = nearestOffer ? Math.max(0, Math.ceil((new Date(nearestOffer.expiresAt).getTime() - tick) / 1000)) : 0

  const handleToggle = async () => {
    if (toggling || locating || !rider) return
    if (online) {
      setToggling(true)
      try {
        const data = await riderService.setAvailability('offline')
        setRider((current) => ({ ...(current || {}), ...data.rider }))
        await refreshProfile()
        toast.info('You are offline. No new delivery offers will be sent to you.')
        void load({ silent: true })
      } catch (err) {
        toast.error(err.message || 'Could not go offline. Please try again.')
      } finally {
        setToggling(false)
      }
      return
    }
    setLocating(true)
    setLocError('')
    try {
      const coords = await getCurrentPosition()
      setToggling(true)
      const data = await riderService.setAvailability('online', coords)
      setRider((current) => ({ ...(current || {}), ...data.rider }))
      setLive({
        lat: coords.lat,
        lng: coords.lng,
        accuracy: coords.accuracy,
        at: Date.now(),
        lastLocationUpdate: new Date().toISOString(),
      })
      await refreshProfile()
      toast.success('You are online. Your location is now shared every 5 seconds.')
      void load({ silent: true })
    } catch (err) {
      if (err?.message) setLocError(err.message)
      toast.error(err.message || 'Could not go online. Allow location access and try again.')
    } finally {
      setToggling(false)
      setLocating(false)
    }
  }

  const firstName = (user?.name || 'Rider').split(' ')[0]
  const markers = location
    ? [
        {
          id: 'me',
          type: online ? 'rider' : 'offline',
          position: location,
          title: 'Your location',
          description: online ? 'Sharing live location' : 'Last known location',
          pulse: online,
        },
      ]
    : []

  return (
    <div>
      <PageHeader
        eyebrow="Rider · Overview"
        title={`${firstName}'s delivery hub`}
        subtitle="Go online to receive nearby offers. While online, Tomato shares your location every 5 seconds so customers can track their order live."
        actions={
          <>
            <button type="button" onClick={() => load()} disabled={loading} className="btn btn-secondary">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link to="/rider/offers" className="btn btn-primary">
              <Radio size={16} /> Available offers
              {offers.length > 0 && <span className="ml-0.5 rounded-full bg-white/25 px-1.5 text-[11px] font-bold">{offers.length}</span>}
            </Link>
          </>
        }
      />

      {error && !rider ? (
        <ErrorState title="Rider overview unavailable" message={error} onRetry={() => load()} />
      ) : (
        <>
          {/* AVAILABILITY + LOCATION */}
          <div className="grid gap-5 xl:grid-cols-[1.15fr_1fr]">
            <section className={`relative overflow-hidden rounded-3xl border p-6 transition-colors sm:p-7 ${online ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/25 dark:bg-emerald-500/[0.07]' : 'border-line bg-[var(--surface)]'}`}>
              <div className={`pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full blur-3xl ${online ? 'bg-emerald-400/20' : 'bg-slate-400/10'}`} />
              <div className="relative">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl ${online ? 'bg-emerald-500 text-white shadow-[0_10px_28px_-10px_rgba(22,163,74,0.7)]' : 'bg-[var(--surface-2)] text-muted'}`}>
                      {online ? <Wifi size={25} /> : <WifiOff size={25} />}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-xl font-extrabold tracking-tight text-main">{online ? "You're online" : "You're offline"}</h2>
                        <StatusBadge status={online ? (rider?.isStale ? 'offline' : rider?.effectiveStatus === 'busy' ? 'busy' : 'online') : 'offline'} label={online ? (rider?.isStale ? 'Location stale' : rider?.effectiveStatus === 'busy' ? 'On a delivery' : 'Available') : 'Offline'} size="xs" />
                      </div>
                      <p className="mt-1.5 max-w-md text-sm leading-6 text-muted">
                        {online
                          ? rider?.isStale
                            ? 'Your last location ping is older than 60 seconds. Keep this tab open and allow location access, or go offline and back online.'
                            : 'You can receive offers from nearby kitchens. Keep this tab open: your location is sent every 5 seconds.'
                          : 'Go online to appear in nearby dispatch searches. Your browser will ask for location permission.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={online}
                    aria-label={online ? 'Go offline' : 'Go online'}
                    onClick={handleToggle}
                    disabled={toggling || locating || !rider}
                    className={`relative h-8 w-14 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-60 ${online ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`}
                  >
                    <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow-sm transition-all duration-200 ${online ? 'left-7' : 'left-1'}`} />
                  </button>
                </div>

                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl bg-[var(--surface)]/80 px-4 py-3.5 backdrop-blur">
                    <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted">
                      {online ? <LocateFixed size={12} /> : <Crosshair size={12} />} {online ? 'Location sharing' : 'Last known location'}
                    </p>
                    <p className="mt-1.5 font-display text-base font-bold text-main">
                      {location ? `${location.lat.toFixed(4)}, ${location.lng.toFixed(4)}` : 'Not shared yet'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {online
                        ? live?.accuracy
                          ? `Accuracy about ${Math.round(live.accuracy)} m · pinged ${timeAgo(lastPing)}`
                          : lastPing
                            ? `Last ping ${timeAgo(lastPing)}`
                            : 'Waiting for the first ping…'
                        : 'Go online to start sending location pings.'}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[var(--surface)]/80 px-4 py-3.5 backdrop-blur">
                    <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted">
                      <Signal size={12} /> Update rhythm
                    </p>
                    <p className="mt-1.5 inline-flex items-center gap-2 font-display text-base font-bold text-main">
                      {online ? <Loader2 size={15} className="animate-spin text-emerald-500" /> : <Timer size={15} className="text-muted" />}
                      Every 5 seconds
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">60 seconds of silence marks you offline automatically.</p>
                  </div>
                </div>

                {online && (
                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
                    <span>Backend last update: {lastPing ? `${formatDateTime(lastPing)} (${timeAgo(lastPing)})` : 'waiting'}</span>
                    <span>Interval: 5s</span>
                  </div>
                )}

                {(locError || (online && rider?.isStale)) && (
                  <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                    <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                    <p>
                      {locError
                        ? `${locError} Location pings stop without permission, and the backend marks silent riders offline after 60 seconds.`
                        : 'Your location is stale. Keep this tab open with location access allowed to stay online.'}
                    </p>
                  </div>
                )}

                <button type="button" onClick={handleToggle} disabled={toggling || locating || !rider} className={`btn btn-lg mt-5 w-full sm:w-auto ${online ? 'btn-secondary' : 'btn-primary'}`}>
                  {toggling || locating ? <Loader2 size={17} className="animate-spin" /> : online ? <WifiOff size={17} /> : <Wifi size={17} />}
                  {locating ? 'Getting your location…' : toggling ? 'Saving…' : online ? 'Go offline' : 'Go online & share location'}
                </button>
              </div>
            </section>

            <section className="card overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
                <div>
                  <h2 className="font-display text-base font-bold text-main">Your live location</h2>
                  <p className="mt-0.5 text-[11px] text-muted">Updates every 5 seconds while you are online.</p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[10px] font-bold text-muted">
                  <Navigation size={11} className="text-tomato-500" /> OpenStreetMap
                </span>
              </div>
              <Map
                height="288px"
                center={location || DEFAULT_CENTER}
                zoom={14}
                markers={markers}
                autoFit={false}
                fitKey={location ? `${location.lat.toFixed(5)},${location.lng.toFixed(5)}` : 'none'}
                className="rounded-none border-0"
              />
              {!location && (
                <p className="border-t border-line bg-amber-50 px-5 py-3 text-[11px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                  No location has been shared yet. Go online and allow location access, or wait for your first ping.
                </p>
              )}
            </section>
          </div>

          {/* OFFER ALERT */}
          {nearestOffer && (
            <div className="mt-5 flex flex-col gap-4 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:border-amber-500/25 dark:from-amber-500/10 dark:to-orange-500/10">
              <div className="flex items-start gap-3.5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber-500 text-white shadow-[0_10px_24px_-10px_rgba(245,158,11,0.8)]">
                  <Radio size={20} />
                </span>
                <div>
                  <p className="font-display text-base font-bold text-main">
                    {offers.length} delivery offer{offers.length > 1 ? 's' : ''} waiting for your response
                  </p>
                  <p className="mt-0.5 text-xs leading-5 text-muted">
                    Nearest offer expires in{' '}
                    <strong className={nearestOfferSeconds <= 10 ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-300'}>
                      {nearestOfferSeconds}s
                    </strong>{' '}
                    · {nearestOffer.restaurant?.name || 'Restaurant'} → {nearestOffer.deliveryAddress || 'Customer'}
                  </p>
                </div>
              </div>
              <Link to="/rider/offers" className="btn btn-primary shrink-0">
                View offers <ArrowRight size={15} />
              </Link>
            </div>
          )}

          {/* STATS */}
          {loading && !rider ? (
            <CardsSkeleton className="mt-5" />
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard title="Today's deliveries" value={stats.todayDeliveries ?? 0} icon={CheckCircle2} accent="green" hint={`Last completed ${formatTime(new Date())}`} />
              <StatCard title="Completed deliveries" value={stats.completedDeliveries ?? rider?.totalDeliveries ?? 0} icon={TrendingUp} accent="navy" hint="All time with Tomato" />
              <StatCard title="Active deliveries" value={stats.activeDeliveries ?? rider?.activeOrders ?? 0} icon={Bike} accent="amber" hint={stats.activeDeliveries ? 'In progress right now' : 'No active delivery'} />
              <StatCard title="Available capacity" value={stats.availableCapacity ?? Math.max(0, (rider?.capacity || 0) - (rider?.activeOrders || 0))} icon={IndianRupee} accent="red" hint={`of ${stats.capacity ?? rider?.capacity ?? 0} delivery slots · ${rider?.capacity || 0} max`} />
            </div>
          )}

          {/* ACTIVE DELIVERIES */}
          <section className="mt-8">
            <div className="mb-4 flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-tomato-500">In progress</p>
                <h2 className="mt-1 font-display text-xl font-bold text-main">Your active deliveries</h2>
              </div>
              {activeOrders.length > 0 && (
                <Link to="/rider/active" className="btn btn-secondary btn-sm shrink-0">
                  Open delivery workspace <ArrowRight size={14} />
                </Link>
              )}
            </div>
            {loading && !rider ? (
              <div className="card space-y-3 p-5">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-3 w-2/3" />
                <Skeleton className="h-10 w-36 rounded-xl" />
              </div>
            ) : activeOrders.length > 0 ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {activeOrders.map((order) => (
                  <div key={order.id} className="card card-hover p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-tomato-500">#{shortId(order.id)}</span>
                      <StatusBadge status={order.status} size="xs" />
                    </div>
                    <h3 className="mt-2 font-display text-base font-bold text-main">{order.restaurant?.name || 'Restaurant'}</h3>
                    <div className="mt-3 space-y-2 text-xs text-muted">
                      <p className="flex items-start gap-2">
                        <Store size={14} className="mt-0.5 shrink-0 text-tomato-500" />
                        <span>
                          <strong className="font-semibold text-main">Pickup:</strong> {order.restaurant?.address || 'See restaurant details'}
                        </span>
                      </p>
                      <p className="flex items-start gap-2">
                        <MapPin size={14} className="mt-0.5 shrink-0 text-tomato-500" />
                        <span>
                          <strong className="font-semibold text-main">Drop-off:</strong> {order.deliveryAddress}
                        </span>
                      </p>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3.5">
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                        <Clock3 size={13} /> Assigned {timeAgo(order.assignedAt)} · {order.customer?.name || 'Customer'}
                      </span>
                      <Link
                        to="/rider/active"
                        state={{ focusOrderId: order.id }}
                        className="btn btn-primary btn-sm"
                      >
                        Open delivery <ArrowRight size={14} />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="card flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
                <div className="flex items-start gap-3.5">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[var(--surface-2)] text-tomato-500">
                    <Bike size={22} />
                  </span>
                  <div>
                    <p className="font-display text-base font-bold text-main">No active delivery</p>
                    <p className="mt-1 max-w-xl text-sm leading-6 text-muted">
                      {online
                        ? 'You are online and eligible for nearby orders. Keep this tab open and accept an offer when it arrives.'
                        : 'Go online from the availability card above, then accept a nearby offer to start delivering.'}
                    </p>
                  </div>
                </div>
                <Link to={online ? '/rider/offers' : '/rider/offers'} className="btn btn-secondary shrink-0">
                  <Radio size={15} /> Browse offers
                </Link>
              </div>
            )}
          </section>

          <p className="mt-6 flex items-start gap-2 rounded-2xl border border-line bg-[var(--surface)] px-4 py-3.5 text-[11px] leading-5 text-muted">
            <Bike size={14} className="mt-0.5 shrink-0 text-tomato-500" />
            One order can only be assigned to one rider. You can accept offers while you have free capacity; a rider at capacity is skipped by dispatch and
            rejected by the API if they try to accept.
          </p>
        </>
      )}
    </div>
  )
}
