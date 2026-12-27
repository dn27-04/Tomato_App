import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Bike,
  CheckCircle2,
  Circle,
  ClipboardList,
  Clock3,
  CreditCard,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  RefreshCw,
  Route,
  Store,
  Timer,
  Utensils,
  XCircle,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Map from '../../components/Map'
import StatusBadge from '../../components/StatusBadge'
import OrderCard from '../../components/OrderCard'
import { EmptyState, ErrorState, ListSkeleton, Skeleton, Spinner } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import { useTracking } from '../../hooks/useTracking'
import orderService from '../../services/orderService'
import { formatCurrency, formatDateTime, formatTime, shortId, timeAgo } from '../../utils/format'
import { toLatLng } from '../../utils/geo'

const ACTIVE_STATUSES = ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP']
const TIMELINE_META = {
  PLACED: { label: 'Order placed', icon: ClipboardList, tone: 'text-sky-600 bg-sky-50 dark:bg-sky-500/10 dark:text-sky-300' },
  ACCEPTED: { label: 'Accepted & preparing', icon: Store, tone: 'text-violet-600 bg-violet-50 dark:bg-violet-500/10 dark:text-violet-300' },
  RIDER_ASSIGNED: { label: 'Rider assigned', icon: Bike, tone: 'text-tomato-600 bg-tomato-50 dark:bg-tomato-500/10 dark:text-tomato-300' },
  READY: { label: 'Ready for pickup', icon: PackageCheck, tone: 'text-amber-600 bg-amber-50 dark:bg-amber-500/10 dark:text-amber-300' },
  PICKED_UP: { label: 'Picked up', icon: Navigation, tone: 'text-blue-600 bg-blue-50 dark:bg-blue-500/10 dark:text-blue-300' },
  DELIVERED: { label: 'Delivered', icon: CheckCircle2, tone: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-500/10 dark:text-emerald-300' },
  CANCELLED: { label: 'Cancelled', icon: XCircle, tone: 'text-red-600 bg-red-50 dark:bg-red-500/10 dark:text-red-300' },
  PAYMENT_FAILED: { label: 'Payment failed', icon: CreditCard, tone: 'text-red-600 bg-red-50 dark:bg-red-500/10 dark:text-red-300' },
  PAYMENT_REFUNDED: { label: 'Payment refunded', icon: CreditCard, tone: 'text-slate-600 bg-slate-100 dark:bg-slate-500/15 dark:text-slate-300' },
}

function TrackIndex() {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    orderService
      .list({ limit: 20, sort: 'newest' })
      .then((data) => {
        if (!active) return
        setOrders((data.orders || []).filter((order) => ACTIVE_STATUSES.includes(order.status)))
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load active orders.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  return (
    <div>
      <PageHeader
        eyebrow="Customer · Live tracking"
        title="Order tracking"
        subtitle="Choose an active order to see the rider move on the map, follow the route and check the live ETA estimate."
        actions={
          <>
            <button type="button" onClick={() => setReloadKey((value) => value + 1)} className="btn btn-secondary" disabled={loading}>
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link to="/customer/orders" className="btn btn-primary">
              <ClipboardList size={16} /> All my orders
            </Link>
          </>
        }
      />
      {error ? (
        <ErrorState title="Tracking is unavailable" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
      ) : loading ? (
        <ListSkeleton rows={3} />
      ) : orders.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Navigation}
            title="No active deliveries right now"
            description="When you place an order, it will appear here so you can watch the kitchen, rider and route update live."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link to="/customer/restaurants" className="btn btn-primary">
                  <Utensils size={16} /> Browse restaurants
                </Link>
                <Link to="/customer/orders" className="btn btn-secondary">
                  View past orders
                </Link>
              </div>
            }
          />
        </div>
      ) : (
        <>
          <p className="mb-3 text-xs text-muted">
            {orders.length} active order{orders.length === 1 ? '' : 's'} · select one to open live tracking
          </p>
          <div className="space-y-3">
            {orders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                to={`/customer/tracking/${order.id}`}
                actions={
                  <>
                    <Link to={`/customer/tracking/${order.id}`} className="btn btn-primary btn-sm">
                      <Navigation size={14} /> Track live
                    </Link>
                    {order.status === 'PLACED' && order.paymentStatus !== 'paid' && (
                      <Link to={`/customer/orders/${order.id}/confirmation`} className="btn btn-secondary btn-sm">
                        <CreditCard size={14} /> Complete payment
                      </Link>
                    )}
                  </>
                }
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function TrackingView({ id }) {
  const toast = useToast()
  const { subscribeToOrder, connected } = useTracking()
  const [tracking, setTracking] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState(null)
  const pollTimer = useRef(null)

  const applySnapshot = useCallback((snapshot) => {
    if (!snapshot || !snapshot.orderId) return
    setTracking((previous) => {
      if (previous && previous.updatedAt && snapshot.updatedAt) {
        const previousTime = new Date(previous.updatedAt).getTime()
        const nextTime = new Date(snapshot.updatedAt).getTime()
        if (nextTime < previousTime) return previous
      }
      return { ...(previous || {}), ...snapshot }
    })
    setLastUpdated(new Date())
    setError('')
  }, [])

  const load = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true)
      try {
        const data = await orderService.track(id)
        applySnapshot(data.tracking || data)
      } catch (err) {
        if (!silent) setError(err.message || 'Could not load tracking for this order.')
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [id, applySnapshot],
  )

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const unsubscribe = subscribeToOrder(id, (snapshot) => applySnapshot(snapshot))
    return () => unsubscribe?.()
  }, [id, subscribeToOrder, applySnapshot])

  useEffect(() => {
    pollTimer.current = window.setInterval(async () => {
      try {
        const data = await orderService.track(id)
        applySnapshot(data.tracking || data)
      } catch {
        // The socket is the primary channel; a failed backup poll is ignored.
      }
    }, 20000)
    return () => window.clearInterval(pollTimer.current)
  }, [id, applySnapshot])

  const refresh = async () => {
    setRefreshing(true)
    try {
      const data = await orderService.track(id)
      applySnapshot(data.tracking || data)
    } catch (err) {
      toast.error(err.message || 'Could not refresh tracking.')
    } finally {
      setRefreshing(false)
    }
  }

  const order = tracking?.order
  const status = tracking?.status || order?.status
  const restaurantLoc = useMemo(
    () => toLatLng(tracking?.restaurantLocation) || toLatLng(tracking?.restaurant?.location),
    [tracking?.restaurantLocation, tracking?.restaurant?.location],
  )
  const riderLoc = useMemo(
    () => toLatLng(tracking?.riderLocation) || toLatLng(tracking?.rider?.location),
    [tracking?.riderLocation, tracking?.rider?.location],
  )
  const destinationLoc = useMemo(() => toLatLng(tracking?.customerLocation) || toLatLng(order?.deliveryLocation), [tracking?.customerLocation, order?.deliveryLocation])

  const route = useMemo(() => {
    const fromServer = (tracking?.route || []).map(toLatLng).filter(Boolean)
    if (fromServer.length >= 2) return fromServer
    if (riderLoc && restaurantLoc && destinationLoc && order?.status === 'READY') return [riderLoc, restaurantLoc, destinationLoc]
    if (restaurantLoc && destinationLoc) return [restaurantLoc, destinationLoc]
    return []
  }, [tracking?.route, riderLoc, restaurantLoc, destinationLoc, order?.status])

  if (loading) {
    return (
      <div>
        <Skeleton className="mb-4 h-5 w-36" />
        <Skeleton className="mb-6 h-9 w-72" />
        <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
          <Skeleton className="h-[460px] rounded-2xl" />
          <div className="space-y-4">
            <Skeleton className="h-36 rounded-2xl" />
            <Skeleton className="h-36 rounded-2xl" />
            <Skeleton className="h-36 rounded-2xl" />
          </div>
        </div>
      </div>
    )
  }

  if (error || !order) {
    return (
      <div>
        <Link to="/customer/tracking" className="btn btn-ghost btn-sm mb-3">
          <ArrowLeft size={15} /> Back to tracking
        </Link>
        <ErrorState
          title="Tracking unavailable"
          message={error || 'You do not have access to this order, or it does not exist.'}
          onRetry={() => load()}
        />
      </div>
    )
  }

  const active = ACTIVE_STATUSES.includes(status)
  const delivered = status === 'DELIVERED'
  const cancelled = status === 'CANCELLED'
  const rider = tracking.rider || order.rider || null
  const riderLastUpdate = tracking.riderLastLocationUpdate || rider?.lastLocationUpdate
  const riderAgeSeconds = riderLastUpdate ? Math.max(0, Math.round((Date.now() - new Date(riderLastUpdate).getTime()) / 1000)) : null
  const riderLocationStale = Boolean(rider && (riderAgeSeconds === null || riderAgeSeconds > 60))
  const dispatchStatus = order.dispatchStatus
  const timeline = tracking.timeline || order.timeline || []
  const pendingPayment = status === 'PLACED' && order.paymentStatus !== 'paid'

  const markers = []
  if (restaurantLoc) {
    markers.push({
      id: 'restaurant',
      type: 'restaurant',
      position: restaurantLoc,
      title: tracking.restaurant?.name || order.restaurant?.name || 'Restaurant',
      description: 'Pickup kitchen',
      popup: (
        <div>
          <strong>{tracking.restaurant?.name || order.restaurant?.name || 'Restaurant'}</strong>
          <div style={{ marginTop: 3 }}>Pickup kitchen</div>
          <div style={{ marginTop: 3, opacity: 0.75 }}>{tracking.restaurant?.address || order.restaurant?.address}</div>
        </div>
      ),
    })
  }
  if (riderLoc) {
    markers.push({
      id: 'rider',
      type: 'rider',
      position: riderLoc,
      title: `${rider?.name || 'Rider'} (live)`,
      description: 'Rider current location',
      pulse: active,
      popup: (
        <div>
          <strong>{rider?.name || 'Your rider'}</strong>
          <div style={{ marginTop: 3 }}>Live location · updated {timeAgo(riderLastUpdate)}</div>
          {riderLocationStale && <div style={{ marginTop: 3, color: '#b45309' }}>Location may be outdated</div>}
        </div>
      ),
    })
  }
  if (destinationLoc) {
    markers.push({
      id: 'destination',
      type: 'destination',
      position: destinationLoc,
      title: 'Delivery address',
      description: order.deliveryAddress,
      popup: (
        <div>
          <strong>Delivery address</strong>
          <div style={{ marginTop: 3 }}>{order.deliveryAddress}</div>
        </div>
      ),
    })
  }

  const fitKey = `${id}:${order.riderId || 'waiting'}:${status}`
  const mapCenter = restaurantLoc || destinationLoc || { lat: 9.9252, lng: 78.1198 }

  return (
    <div>
      <Link to="/customer/tracking" className="btn btn-ghost btn-sm mb-3">
        <ArrowLeft size={15} /> All active orders
      </Link>
      <PageHeader
        eyebrow="Customer · Live tracking"
        title={`Order #${shortId(order.id)}`}
        subtitle={`${order.restaurant?.name || 'Restaurant'} · ${order.items?.reduce((sum, item) => sum + item.quantity, 0) || 0} item(s)`}
        actions={
          <>
            <Link to={`/customer/orders/${order.id}/confirmation`} className="btn btn-secondary">
              Receipt
            </Link>
            <button type="button" onClick={refresh} disabled={refreshing} className="btn btn-primary">
              <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /> Refresh
            </button>
          </>
        }
      />

      {pendingPayment && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
          <p className="inline-flex items-start gap-2">
            <CreditCard size={16} className="mt-0.5 shrink-0" /> Payment is still pending, so the kitchen has not accepted this order yet.
          </p>
          <Link to={`/customer/orders/${order.id}/confirmation`} className="btn btn-primary btn-sm shrink-0">
            Complete payment <ArrowRight size={14} />
          </Link>
        </div>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[1.55fr_1fr]">
        {/* LEFT: MAP + TIMELINE */}
        <div className="min-w-0 space-y-6">
          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={status} label={status === 'ACCEPTED' ? 'Preparing' : undefined} />
                <StatusBadge status={order.paymentStatus} size="xs" dot={false} />
              </div>
              <div className="flex items-center gap-2 text-[11px] text-muted">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-bold ${
                    connected
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
                      : 'border-line bg-[var(--surface-2)]'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'animate-pulse bg-emerald-500' : 'bg-slate-400'}`} />
                  {connected ? 'Live updates connected' : 'Reconnecting live updates'}
                </span>
                {lastUpdated && <span className="hidden sm:inline">Synced {formatTime(lastUpdated)}</span>}
              </div>
            </div>
            <Map
              height="420px"
              center={mapCenter}
              zoom={15}
              markers={markers}
              route={route}
              fitKey={fitKey}
              className="rounded-none border-0 border-b border-line"
            />
            {markers.length === 0 && (
              <div className="border-b border-line bg-amber-50 px-5 py-3 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                Map coordinates are unavailable for this order right now.
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 sm:p-5">
              <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Remaining distance</p>
                <p className="mt-1 inline-flex items-center gap-1.5 font-display text-base font-bold text-main">
                  <Route size={14} className="text-tomato-500" />
                  {tracking.remainingDistanceKm !== undefined && tracking.remainingDistanceKm !== null ? `${tracking.remainingDistanceKm} km` : '—'}
                </p>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Rider location</p>
                <p className="mt-1 truncate font-display text-base font-bold text-main">
                  {riderLoc ? `${riderLoc.lat.toFixed(3)}, ${riderLoc.lng.toFixed(3)}` : rider ? 'Waiting' : 'Not assigned'}
                </p>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Last rider ping</p>
                <p className="mt-1 font-display text-base font-bold text-main">{riderLastUpdate ? timeAgo(riderLastUpdate) : '—'}</p>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Live update rate</p>
                <p className="mt-1 font-display text-base font-bold text-main">Every 5s</p>
              </div>
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-navy-50 text-navy-700 dark:bg-white/10 dark:text-white">
                <Clock3 size={19} />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold text-main">Order timeline</h2>
                <p className="text-xs text-muted">Every milestone recorded by Tomato, newest last.</p>
              </div>
            </div>
            {timeline.length === 0 ? (
              <p className="mt-5 rounded-xl bg-[var(--surface-2)] px-4 py-4 text-sm text-muted">No timeline events are available yet.</p>
            ) : (
              <ol className="mt-5 space-y-0">
                {timeline.map((event, index) => {
                  const meta = TIMELINE_META[event.status] || { label: String(event.status || 'Update').replace(/_/g, ' '), icon: Circle, tone: 'text-slate-600 bg-slate-100 dark:bg-white/10 dark:text-slate-200' }
                  const Icon = meta.icon
                  const last = index === timeline.length - 1
                  return (
                    <li key={`${event.status}-${index}`} className="relative flex gap-3.5 pb-5 last:pb-0">
                      {!last && <span className="absolute left-[17px] top-9 h-[calc(100%-28px)] w-px bg-[var(--line)]" />}
                      <span className={`relative z-10 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${meta.tone}`}>
                        <Icon size={16} />
                      </span>
                      <div className="min-w-0 flex-1 pt-1">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <p className="text-sm font-bold capitalize text-main">{meta.label}</p>
                          <p className="text-[11px] text-muted">{formatDateTime(event.at)}</p>
                        </div>
                        {event.note && <p className="mt-1 text-xs leading-5 text-muted">{event.note}</p>}
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </section>
        </div>

        {/* RIGHT: ETA, RIDER, DETAILS */}
        <div className="space-y-5">
          <section className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-main">Delivery estimate</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                <Timer size={11} /> Estimate only
              </span>
            </div>
            {delivered ? (
              <>
                <p className="mt-4 font-display text-3xl font-extrabold tracking-tight text-emerald-600 dark:text-emerald-400">Delivered</p>
                <p className="mt-1.5 text-sm text-muted">Completed at {formatDateTime(order.deliveredAt)}</p>
              </>
            ) : cancelled ? (
              <>
                <p className="mt-4 font-display text-3xl font-extrabold tracking-tight text-red-600 dark:text-red-400">Cancelled</p>
                <p className="mt-1.5 text-sm text-muted">There is no delivery ETA for a cancelled order.</p>
              </>
            ) : (
              <>
                <div className="mt-4 flex items-end justify-between gap-4">
                  <div>
                    <p className="font-display text-3xl font-extrabold tracking-tight text-main">
                      {tracking.etaMinutes ? `${tracking.etaMinutes} min` : '—'}
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      {tracking.estimatedArrival ? `Estimated arrival around ${formatTime(tracking.estimatedArrival)}` : 'Waiting for route data'}
                    </p>
                  </div>
                  <span className="rounded-xl bg-tomato-50 px-3 py-2 text-center dark:bg-tomato-500/10">
                    <span className="block font-display text-lg font-extrabold text-tomato-600 dark:text-tomato-300">{tracking.progressPercent ?? 0}%</span>
                    <span className="text-[10px] font-semibold text-muted">progress</span>
                  </span>
                </div>
                <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-tomato-500 to-amber-400 transition-all duration-700"
                    style={{ width: `${Math.max(3, Math.min(100, tracking.progressPercent ?? 0))}%` }}
                  />
                </div>
                <p className="mt-3 text-[11px] leading-5 text-muted">
                  {tracking.etaNote ||
                    'Estimate only. Uses straight-line distance at an assumed average rider speed and does not include live traffic.'}
                </p>
              </>
            )}
          </section>

          {/* RIDER */}
          <section className="card p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold text-main">{delivered ? 'Delivered by' : 'Your rider'}</h2>
            {rider ? (
              <>
                <div className="mt-4 flex items-center gap-3.5">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-tomato-500 font-display text-base font-bold text-white shadow-glow">
                    {(rider.name || 'R').split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-base font-bold text-main">{rider.name || 'Tomato rider'}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {rider.vehicle || 'Bike'} · {rider.totalDeliveries ?? 0} deliveries
                    </p>
                  </div>
                  {rider.phone && (
                    <a href={`tel:${rider.phone}`} className="btn btn-secondary btn-icon shrink-0" aria-label={`Call ${rider.name}`} title="Call rider">
                      <Phone size={16} />
                    </a>
                  )}
                </div>
                <div className="mt-4 grid gap-2 rounded-2xl bg-[var(--surface-2)] p-4 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted">Last location update</span>
                    <span className="font-semibold text-main">{riderLastUpdate ? `${timeAgo(riderLastUpdate)} (${formatTime(riderLastUpdate)})` : 'Unavailable'}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted">Live position</span>
                    <span className="font-semibold text-main">{riderLoc ? `${riderLoc.lat.toFixed(4)}, ${riderLoc.lng.toFixed(4)}` : 'Waiting for ping'}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted">Location status</span>
                    <span className={`font-semibold ${riderLocationStale ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {riderLocationStale ? 'May be outdated' : 'Fresh'}
                    </span>
                  </div>
                </div>
                {riderLocationStale && active && (
                  <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[11px] leading-5 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                    The rider has not sent a location update in the last 60 seconds, so the marker may not reflect their real position. The rider is marked
                    offline automatically after 60 seconds of silence.
                  </p>
                )}
                {riderLoc && (
                  <p className="mt-3 text-[11px] text-muted">
                    Rider marker on the map reflects the last location ping received by the backend.
                  </p>
                )}
              </>
            ) : cancelled ? (
              <p className="mt-3 rounded-xl bg-[var(--surface-2)] px-4 py-4 text-sm text-muted">This order was cancelled before a rider was assigned.</p>
            ) : (
              <div className="mt-4 flex items-start gap-3 rounded-2xl border border-line bg-[var(--surface-2)] p-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--surface)] text-tomato-500 shadow-sm">
                  {status === 'READY' ? <Spinner size={18} /> : <Bike size={18} />}
                </span>
                <div>
                  <p className="text-sm font-bold text-main">
                    {status === 'READY'
                      ? dispatchStatus === 'exhausted'
                        ? 'No rider could be assigned yet'
                        : 'Finding the nearest available rider…'
                      : status === 'ACCEPTED'
                        ? 'A rider will be requested when the kitchen marks it READY'
                        : status === 'PLACED'
                          ? 'Waiting for payment confirmation'
                          : 'Rider not assigned yet'}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-muted">
                    {status === 'READY'
                      ? dispatchStatus === 'exhausted'
                        ? 'Dispatch attempts were exhausted. Operations can retry dispatch, and the order stays in the READY queue.'
                        : 'Tomato is offering this order to the closest online riders with free capacity. Each offer expires after 30 seconds.'
                      : 'This page updates automatically as the restaurant and dispatch worker progress the order.'}
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* ORDER SUMMARY */}
          <section className="card p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold text-main">Delivery details</h2>
            <dl className="mt-4 space-y-3.5 text-sm">
              <div className="flex items-start gap-3">
                <Store size={16} className="mt-0.5 shrink-0 text-tomato-500" />
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Pickup</dt>
                  <dd className="mt-0.5 font-semibold text-main">{order.restaurant?.name || 'Restaurant'}</dd>
                  <dd className="text-xs leading-5 text-muted">{order.restaurant?.address || '—'}</dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <MapPin size={16} className="mt-0.5 shrink-0 text-tomato-500" />
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Drop-off</dt>
                  <dd className="mt-0.5 leading-6 text-main">{order.deliveryAddress}</dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Utensils size={16} className="mt-0.5 shrink-0 text-tomato-500" />
                <div className="min-w-0">
                  <dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Items</dt>
                  <dd className="mt-1 space-y-1">
                    {(order.items || []).map((item, index) => (
                      <p key={`${item.name}-${index}`} className="flex justify-between gap-4 text-xs text-main">
                        <span className="truncate">
                          {item.quantity}× {item.name}
                        </span>
                        <span className="shrink-0 font-semibold">{formatCurrency(item.price * item.quantity)}</span>
                      </p>
                    ))}
                  </dd>
                </div>
              </div>
            </dl>
            <div className="mt-4 flex items-center justify-between border-t border-line pt-3.5">
              <span className="text-sm font-semibold text-muted">Order total</span>
              <span className="font-display text-lg font-extrabold text-main">{formatCurrency(order.total, order.currency)}</span>
            </div>
            <p className="mt-2 text-[11px] text-muted">Placed {formatDateTime(order.createdAt, { year: true })}</p>
          </section>
        </div>
      </div>
    </div>
  )
}

export default function OrderTracking() {
  const { id } = useParams()
  return id ? <TrackingView key={id} id={id} /> : <TrackIndex />
}
