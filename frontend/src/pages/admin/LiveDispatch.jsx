import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Bike,
  Clock3,
  ListOrdered,
  MapPin,
  PackageCheck,
  Radio,
  RefreshCw,
  RotateCcw,
  Store,
  Timer,
  TrendingUp,
  WifiOff,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import Map from '../../components/Map'
import { CardsSkeleton, ErrorState, Skeleton } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import { useTracking } from '../../hooks/useTracking'
import adminService from '../../services/adminService'
import { toLatLng } from '../../utils/geo'
import { formatCurrency, formatTime, shortId, timeAgo } from '../../utils/format'

const FILTERS = [
  { value: 'all', label: 'All riders' },
  { value: 'available', label: 'Available' },
  { value: 'busy', label: 'Busy' },
  { value: 'offline', label: 'Offline' },
  { value: 'active', label: 'Active deliveries' },
]
const ROUTE_COLORS = { READY: '#F59E0B', PICKED_UP: '#3B82F6' }
const LEGEND = [
  { label: 'Available rider', color: 'bg-emerald-500', symbol: '🛵' },
  { label: 'Busy rider', color: 'bg-amber-500', symbol: '🛵' },
  { label: 'Offline rider', color: 'bg-slate-400', symbol: '🛵' },
  { label: 'Restaurant', color: 'bg-navy-900 dark:bg-white', symbol: '🍽' },
  { label: 'Drop-off', color: 'bg-tomato-500', symbol: '📍' },
]

function dispatchLabel(order, openOffer) {
  if (order.riderId) return 'Assigned'
  if (openOffer) return 'Offer pending'
  if (order.dispatchStatus === 'exhausted') return 'Exhausted'
  if (order.dispatchStatus === 'waiting') return 'Waiting for rider'
  if (order.dispatchStatus === 'offered') return 'Offer sending'
  return 'Queued'
}

export default function LiveDispatch() {
  const toast = useToast()
  const { socket } = useTracking()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [selectedId, setSelectedId] = useState(null)
  const [retrying, setRetrying] = useState('')
  const [tick, setTick] = useState(Date.now())
  const clockOffsetRef = useRef(0)
  const reloadTimer = useRef(null)

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    try {
      const res = await adminService.liveDispatch()
      clockOffsetRef.current = res.generatedAt ? new Date(res.generatedAt).getTime() - Date.now() : 0
      setData(res)
      const orders = res.orders || []
      setSelectedId((previous) => {
        if (previous && orders.some((order) => String(order.id) === String(previous))) return previous
        return orders[0]?.id || null
      })
      setError('')
    } catch (err) {
      if (!silent) setError(err.message || 'Could not load live dispatch data.')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const timer = window.setInterval(() => setTick(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load({ silent: true })
    }, 12000)
    return () => window.clearInterval(timer)
  }, [load])

  useEffect(() => {
    if (!socket) return undefined
    const onDispatch = (payload) => {
      if (payload?.type === 'dispatch_exhausted') {
        toast.warning(`No rider available for order #${shortId(payload.orderId || '')}. Dispatch attempts are exhausted.`)
      }
      window.clearTimeout(reloadTimer.current)
      reloadTimer.current = window.setTimeout(() => load({ silent: true }), 450)
    }
    socket.on('dispatch:update', onDispatch)
    return () => {
      socket.off('dispatch:update', onDispatch)
      window.clearTimeout(reloadTimer.current)
    }
  }, [socket, toast, load])

  const riders = data?.riders || []
  const restaurants = data?.restaurants || []
  const orders = data?.orders || []
  const offers = data?.offers || []
  const stats = data?.stats || {}

  const filteredRiders = useMemo(() => {
    switch (filter) {
      case 'available':
        return riders.filter((rider) => rider.effectiveStatus === 'available')
      case 'busy':
        return riders.filter((rider) => rider.effectiveStatus === 'busy')
      case 'offline':
        return riders.filter((rider) => rider.effectiveStatus === 'offline')
      case 'active':
        return riders.filter((rider) => rider.activeOrders > 0)
      default:
        return riders
    }
  }, [riders, filter])

  const selectedOrder = orders.find((order) => String(order.id) === String(selectedId)) || orders[0] || null
  const selectedOffer = selectedOrder ? offers.find((offer) => String(offer.orderId) === String(selectedOrder.id)) : null

  const offerSeconds = (offer) => Math.max(0, Math.ceil((new Date(offer.expiresAt).getTime() - (tick + clockOffsetRef.current)) / 1000))

  const refresh = async () => {
    setRefreshing(true)
    await load({ silent: true })
    setRefreshing(false)
  }

  const retryDispatch = async (order) => {
    if (!order || retrying) return
    setRetrying(order.id)
    try {
      const force = order.dispatchStatus === 'exhausted'
      const res = await adminService.retryDispatch(order.id, force)
      toast.success(force ? `Dispatch attempts reset and job queued for order #${shortId(order.id)}.` : `Dispatch job queued for order #${shortId(order.id)}.`)
      if (res?.queued === false) toast.info('Dispatch request accepted.')
      await load({ silent: true })
    } catch (err) {
      toast.error(err.message || 'Could not queue a retry.')
    } finally {
      setRetrying('')
    }
  }

  // Map markers and routes
  const markers = []
  for (const restaurant of restaurants) {
    const position = toLatLng(restaurant.location)
    if (!position) continue
    markers.push({
      id: `rest-${restaurant.id}`,
      type: 'restaurant',
      position,
      title: restaurant.name,
      description: restaurant.address,
      popup: (
        <div>
          <strong>{restaurant.name}</strong>
          <div style={{ marginTop: 3 }}>{restaurant.cuisine} · {restaurant.isAvailable ? 'Open' : 'Closed'}</div>
          <div style={{ marginTop: 3, opacity: 0.75 }}>{restaurant.address}</div>
        </div>
      ),
    })
  }
  for (const rider of filteredRiders) {
    const position = toLatLng(rider.location)
    if (!position) continue
    markers.push({
      id: `rider-${rider.id}`,
      type: rider.effectiveStatus === 'available' ? 'available' : rider.effectiveStatus === 'busy' ? 'busy' : 'offline',
      position,
      title: `${rider.name} · ${rider.effectiveStatus}`,
      description: `${rider.activeOrders}/${rider.capacity} active deliveries`,
      pulse: rider.effectiveStatus === 'busy',
      popup: (
        <div>
          <strong>{rider.name}</strong>
          <div style={{ marginTop: 3, textTransform: 'capitalize' }}>{rider.effectiveStatus} · {rider.activeOrders}/{rider.capacity} active</div>
          <div style={{ marginTop: 3 }}>Last ping: {rider.lastLocationUpdate ? timeAgo(rider.lastLocationUpdate) : 'never'}</div>
          <div style={{ marginTop: 3, opacity: 0.75 }}>Rider ID: {rider.id}</div>
        </div>
      ),
    })
  }
  for (const order of orders) {
    const position = toLatLng(order.deliveryLocation)
    if (!position) continue
    const offer = offers.find((entry) => String(entry.orderId) === String(order.id))
    markers.push({
      id: `order-${order.id}`,
      type: 'destination',
      position,
      title: `Order #${shortId(order.id)} · ${order.status}`,
      description: order.riderName ? `Rider: ${order.riderName}` : 'Waiting for a rider',
      popup: (
        <div>
          <strong>Order #{shortId(order.id)} · {order.status}</strong>
          <div style={{ marginTop: 3 }}>{order.restaurant?.name} → {order.customer?.name}</div>
          <div style={{ marginTop: 3 }}>{order.riderName ? `Rider: ${order.riderName}` : offer ? 'Offer pending' : 'No rider assigned yet'}</div>
          <div style={{ marginTop: 3, opacity: 0.75 }}>{order.deliveryAddress}</div>
        </div>
      ),
      onClick: () => setSelectedId(order.id),
    })
  }

  let selectedRoute = []
  if (selectedOrder) {
    selectedRoute = (selectedOrder.route || []).map(toLatLng).filter(Boolean)
    if (selectedRoute.length < 2) {
      const restaurantLoc = toLatLng(selectedOrder.restaurant?.location)
      const destinationLoc = toLatLng(selectedOrder.deliveryLocation)
      if (restaurantLoc && destinationLoc) selectedRoute = [restaurantLoc, destinationLoc]
    }
  }
  const extraRoutes = orders
    .filter((order) => !selectedOrder || String(order.id) !== String(selectedOrder.id))
    .map((order) => {
      const points = (order.route || []).map(toLatLng).filter(Boolean)
      const restaurantLoc = toLatLng(order.restaurant?.location)
      const destinationLoc = toLatLng(order.deliveryLocation)
      const fallback = restaurantLoc && destinationLoc ? [restaurantLoc, destinationLoc] : []
      return {
        id: order.id,
        points: points.length >= 2 ? points : fallback,
        color: ROUTE_COLORS[order.status] || '#64748B',
        dashArray: '2 8',
      }
    })
    .filter((entry) => entry.points.length >= 2)

  const fitKey = `${filter}-${selectedOrder?.id || 'none'}-${orders.length}-${filteredRiders.length}`
  const mapCenter = toLatLng(selectedOrder?.deliveryLocation) || { lat: 9.9252, lng: 78.1198 }

  return (
    <div>
      <PageHeader
        eyebrow="Admin · Live dispatch"
        title="Live dispatch monitor"
        subtitle="Watch riders, kitchens, open offers and active deliveries. Socket.IO pushes every dispatch event; the map also refreshes on a timer as a backup."
        actions={
          <>
            <button type="button" onClick={refresh} disabled={refreshing} className="btn btn-secondary">
              <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link to="/admin/riders" className="btn btn-primary">
              <Bike size={16} /> Manage riders
            </Link>
          </>
        }
      />

      {error && !data ? (
        <ErrorState title="Live dispatch unavailable" message={error} onRetry={() => load()} />
      ) : (
        <>
          {loading && !data ? (
            <CardsSkeleton count={6} className="xl:grid-cols-3 2xl:grid-cols-6" />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
              {[
                { label: 'Available riders', value: stats.available ?? 0, icon: Bike, tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300' },
                { label: 'Busy riders', value: stats.busy ?? 0, icon: TrendingUp, tone: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300' },
                { label: 'Offline riders', value: stats.offline ?? 0, icon: WifiOff, tone: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300' },
                { label: 'Active deliveries', value: stats.activeDeliveries ?? 0, icon: PackageCheck, tone: 'bg-tomato-50 text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300' },
                { label: 'Waiting for rider', value: stats.waitingForRider ?? 0, icon: Timer, tone: 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300' },
                { label: 'Open offers', value: stats.openOffers ?? 0, icon: Radio, tone: 'bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300' },
              ].map((item) => {
                const Icon = item.icon
                return (
                  <div key={item.label} className="card flex items-center gap-3 p-4">
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${item.tone}`}>
                      <Icon size={18} />
                    </span>
                    <div className="min-w-0">
                      <p className="font-display text-xl font-extrabold leading-none text-main">{item.value}</p>
                      <p className="mt-1.5 truncate text-[11px] font-medium text-muted">{item.label}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* MAP */}
          <section className="card mt-5 overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:px-5 xl:flex-row xl:items-center xl:justify-between">
              <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {FILTERS.map((entry) => (
                  <button
                    key={entry.value}
                    type="button"
                    onClick={() => setFilter(entry.value)}
                    className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                      filter === entry.value
                        ? 'border-tomato-500 bg-tomato-500 text-white shadow-glow'
                        : 'border-line bg-[var(--surface)] text-muted hover:border-tomato-300 hover:text-main'
                    }`}
                  >
                    {entry.label}
                    {entry.value === 'active' ? ` (${stats.activeDeliveries ?? 0})` : ''}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[10px] font-semibold text-muted">
                {LEGEND.map((item) => (
                  <span key={item.label} className="inline-flex items-center gap-1.5">
                    <span className={`grid h-5 w-5 place-items-center rounded-full text-[9px] ${item.color}`}>{item.color.includes('bg-navy') ? '🍽' : item.color.includes('bg-tomato') ? '📍' : '🛵'}</span>
                    {item.label}
                  </span>
                ))}
              </div>
            </div>

            {loading && !data ? (
              <Skeleton className="h-[460px] w-full rounded-none" />
            ) : (
              <>
                <Map
                  height="470px"
                  center={mapCenter}
                  zoom={13}
                  markers={markers}
                  route={selectedRoute}
                  extraRoutes={extraRoutes}
                  fitKey={fitKey}
                  className="rounded-none border-0"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-[11px] text-muted sm:px-5">
                  <p>
                    Showing <strong className="text-main">{filteredRiders.length}</strong> of <strong className="text-main">{riders.length}</strong> riders,{' '}
                    <strong className="text-main">{restaurants.length}</strong> kitchens and <strong className="text-main">{orders.length}</strong> active deliver
                    {orders.length === 1 ? 'y' : 'ies'}. Click a drop-off pin or a row to highlight its route.
                  </p>
                  <p className="inline-flex items-center gap-1.5">
                    <Clock3 size={12} /> Generated {formatTime(data?.generatedAt || new Date())} · ETA values are estimates
                  </p>
                </div>
              </>
            )}
          </section>

          {/* DISPATCH DETAILS */}
          <div className="mt-6 grid items-start gap-6 xl:grid-cols-[1.25fr_1fr]">
            {/* ACTIVE DELIVERIES */}
            <section className="card overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Dispatch queue</p>
                  <h2 className="mt-1 font-display text-lg font-bold text-main">Active deliveries &amp; dispatch info</h2>
                </div>
                <span className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-[11px] font-bold text-main">{orders.length}</span>
              </div>
              {orders.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                  <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[var(--surface-2)] text-tomato-500">
                    <PackageCheck size={25} />
                  </span>
                  <p className="mt-4 font-display text-base font-bold text-main">No active deliveries right now</p>
                  <p className="mt-1 max-w-sm text-xs leading-5 text-muted">
                    Orders that are READY, paid and waiting for a rider — or already picked up — appear here with their live dispatch state.
                  </p>
                </div>
              ) : (
                <div className="scroll-thin max-h-[560px] divide-y divide-[var(--line)] overflow-y-auto">
                  {orders.map((order) => {
                    const offer = offers.find((entry) => String(entry.orderId) === String(order.id))
                    const isSelected = selectedOrder && String(order.id) === String(selectedOrder.id)
                    const seconds = offer ? offerSeconds(offer) : 0
                    const canRetry = order.status === 'READY' && !order.riderId
                    return (
                      <div
                        key={order.id}
                        className={`p-4 transition sm:px-5 ${isSelected ? 'bg-tomato-50/70 dark:bg-tomato-500/[0.08]' : 'hover:bg-[var(--surface-2)]/70'}`}
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                          <button type="button" onClick={() => setSelectedId(order.id)} className="min-w-0 flex-1 text-left">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-md bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] font-bold text-tomato-600 shadow-sm dark:text-tomato-300">
                                Order #{shortId(order.id)}
                              </span>
                              <StatusBadge status={order.status} size="xs" />
                              <StatusBadge status={order.paymentStatus} size="xs" dot={false} />
                              {isSelected && (
                                <span className="rounded-full bg-tomato-500 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-white">On map</span>
                              )}
                            </div>
                            <p className="mt-2 truncate text-sm font-bold text-main">
                              {order.restaurant?.name || 'Restaurant'} → {order.customer?.name || 'Customer'}
                            </p>
                            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-muted lg:grid-cols-3">
                              <span>
                                Rider: <strong className="font-semibold text-main">{order.riderName || 'Unassigned'}</strong>
                              </span>
                              <span>
                                Rider ID: <strong className="font-mono font-semibold text-main">{order.riderId ? shortId(order.riderId, 6) : '—'}</strong>
                              </span>
                              <span>
                                Offer status:{' '}
                                <strong
                                  className={`font-semibold ${
                                    offer ? 'text-amber-700 dark:text-amber-300' : order.riderId ? 'text-emerald-700 dark:text-emerald-300' : order.dispatchStatus === 'exhausted' ? 'text-red-600 dark:text-red-400' : 'text-main'
                                  }`}
                                >
                                  {dispatchLabel(order, offer)}
                                </strong>
                              </span>
                              <span>
                                Offer expiry:{' '}
                                <strong className={`font-semibold ${offer ? (seconds <= 5 ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-300') : 'text-main'}`}>
                                  {offer ? `${seconds}s left` : '—'}
                                </strong>
                              </span>
                              <span>
                                Distance: <strong className="font-semibold text-main">{order.distanceKm ?? 0} km</strong>
                              </span>
                              <span>
                                ETA: <strong className="font-semibold text-main">~{order.etaMinutes ?? 1} min (est.)</strong>
                              </span>
                              <span>
                                Assigned rider: <strong className="font-semibold text-main">{order.riderName || 'Not yet'}</strong>
                              </span>
                              <span>
                                Order total: <strong className="font-semibold text-main">{formatCurrency(order.total, order.currency)}</strong>
                              </span>
                              <span className="truncate">
                                Drop-off: <strong className="font-semibold text-main">{order.deliveryAddress}</strong>
                              </span>
                            </div>
                          </button>
                          {canRetry && (
                            <button
                              type="button"
                              onClick={() => retryDispatch(order)}
                              disabled={Boolean(retrying)}
                              className="btn btn-secondary btn-sm shrink-0"
                              title={order.dispatchStatus === 'exhausted' ? 'Reset attempts and enqueue a new dispatch job' : 'Enqueue another dispatch job'}
                            >
                              {retrying === order.id ? <RefreshCw size={13} className="animate-spin" /> : <RotateCcw size={13} />}
                              {retrying === order.id ? 'Queuing…' : order.dispatchStatus === 'exhausted' ? 'Retry (reset)' : 'Retry dispatch'}
                            </button>
                          )}
                        </div>
                        {order.status === 'READY' && !order.riderId && order.dispatchStatus === 'exhausted' && (
                          <p className="mt-2.5 flex items-start gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] leading-5 text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                            <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                            No eligible rider was found after the configured attempts. Retry resets the attempt counter and queues a fresh dispatch job.
                          </p>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            {/* OFFERS + RIDERS */}
            <div className="space-y-6">
              {/* OPEN OFFERS */}
              <section className="card overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Live offers</p>
                    <h2 className="mt-1 font-display text-lg font-bold text-main">Open offers</h2>
                  </div>
                  <span className="rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">{offers.length} pending</span>
                </div>
                {offers.length === 0 ? (
                  <p className="px-5 py-7 text-center text-xs leading-5 text-muted">
                    No open offers right now. When dispatch offers a READY order to a rider, the 30-second expiry window appears here.
                  </p>
                ) : (
                  <ul className="scroll-thin max-h-[280px] divide-y divide-[var(--line)] overflow-y-auto">
                    {offers.map((offer) => {
                      const seconds = offerSeconds(offer)
                      const percent = Math.max(0, Math.min(100, Math.round((seconds / 30) * 100)))
                      const tone = seconds <= 5 ? 'text-red-600 dark:text-red-400' : seconds <= 15 ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'
                      const bar = seconds <= 5 ? 'bg-red-500' : seconds <= 15 ? 'bg-amber-500' : 'bg-emerald-500'
                      return (
                        <li key={offer.id} className="px-5 py-3.5">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-mono text-[11px] font-bold text-tomato-600 dark:text-tomato-300">
                                Offer #{shortId(offer.id, 8)} → Order #{shortId(offer.orderId)}
                              </p>
                              <p className="mt-1 truncate text-xs font-semibold text-main">
                                {offer.riderName || 'Rider'} <span className="font-mono font-normal text-muted">({shortId(offer.riderId, 6)})</span>
                              </p>
                              <p className="mt-0.5 text-[11px] text-muted">
                                {offer.distanceKm ?? 0} km from kitchen · ~{offer.etaMinutes ?? 0} min total (est.) · {offer.status}
                              </p>
                            </div>
                            <span className={`shrink-0 text-right font-display text-base font-extrabold ${tone}`}>
                              {seconds}s
                              <span className="block text-[9px] font-semibold uppercase tracking-[0.08em] text-muted">to expire</span>
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
                            <div className={`h-full rounded-full transition-all duration-1000 ease-linear ${bar}`} style={{ width: `${percent}%` }} />
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
                <p className="border-t border-line bg-[var(--surface-2)] px-5 py-3 text-[11px] text-muted">
                  Offers expire automatically after 30 seconds (configurable). An expired offer is never accepted and the next nearest rider is tried.
                </p>
              </section>

              {/* RIDERS IN VIEW */}
              <section className="card overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Riders on map</p>
                    <h2 className="mt-1 font-display text-lg font-bold text-main">{FILTERS.find((entry) => entry.value === filter)?.label}</h2>
                  </div>
                  <span className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-[11px] font-bold text-main">{filteredRiders.length}</span>
                </div>
                {filteredRiders.length === 0 ? (
                  <p className="px-5 py-7 text-center text-xs leading-5 text-muted">No riders match this filter right now.</p>
                ) : (
                  <ul className="scroll-thin max-h-[300px] divide-y divide-[var(--line)] overflow-y-auto">
                    {filteredRiders.slice(0, 80).map((rider) => (
                      <li key={rider.id} className="flex items-center gap-3 px-5 py-3">
                        <span
                          className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white ${
                            rider.effectiveStatus === 'available' ? 'bg-emerald-500' : rider.effectiveStatus === 'busy' ? 'bg-amber-500' : 'bg-slate-400'
                          }`}
                        >
                          <Bike size={16} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-main">{rider.name}</p>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {rider.activeOrders}/{rider.capacity} active · {rider.lastLocationUpdate ? `pinged ${timeAgo(rider.lastLocationUpdate)}` : 'no ping yet'}
                            {rider.isStale ? ' · stale' : ''}
                          </p>
                        </div>
                        <StatusBadge
                          status={rider.effectiveStatus}
                          label={rider.effectiveStatus === 'available' ? 'Available' : rider.effectiveStatus === 'busy' ? 'Busy' : 'Offline'}
                          size="xs"
                          className="shrink-0"
                        />
                      </li>
                    ))}
                  </ul>
                )}
                {filteredRiders.length > 80 && (
                  <p className="border-t border-line bg-[var(--surface-2)] px-5 py-2.5 text-[11px] text-muted">
                    Showing the first 80 of {filteredRiders.length} riders. Narrow the filter to see a smaller set.
                  </p>
                )}
              </section>
            </div>
          </div>

          <p className="mt-5 flex items-start gap-2 rounded-2xl border border-line bg-[var(--surface)] px-4 py-3.5 text-[11px] leading-5 text-muted">
            <ListOrdered size={14} className="mt-0.5 shrink-0 text-tomato-500" />
            Map pins use rider, restaurant and customer coordinates from MongoDB. <Store size={12} className="mx-0.5 inline" /> Kitchens are always shown;{' '}
            <MapPin size={12} className="mx-0.5 inline" /> delivery pins are READY and PICKED_UP orders. Routes and ETAs are estimates based on straight-line
            distance.
          </p>
        </>
      )}
    </div>
  )
}
