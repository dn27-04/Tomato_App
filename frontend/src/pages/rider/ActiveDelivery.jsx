import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Bike,
  CheckCircle2,
  Clock3,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  Radio,
  RefreshCw,
  Route,
  Store,
  Timer,
  Utensils,
  WifiOff,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import Map from '../../components/Map'
import { EmptyState, ErrorState, Skeleton, Spinner } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import { useAuth } from '../../hooks/useAuth'
import orderService from '../../services/orderService'
import riderService from '../../services/riderService'
import { directionsUrl, toLatLng } from '../../utils/geo'
import { formatCurrency, formatTime, shortId, timeAgo } from '../../utils/format'

const ACTIVE_STATUSES = ['READY', 'PICKED_UP']

export default function ActiveDelivery() {
  const toast = useToast()
  const location = useLocation()
  const { profile } = useAuth()
  const [orders, setOrders] = useState([])
  const [selectedId, setSelectedId] = useState(location.state?.focusOrderId || null)
  const [tracking, setTracking] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [actionError, setActionError] = useState('')
  const [busyAction, setBusyAction] = useState('')
  const [lastSync, setLastSync] = useState(null)
  const selectedIdRef = useRef(selectedId)
  const focusRef = useRef(location.state?.focusOrderId || null)

  useEffect(() => {
    selectedIdRef.current = selectedId
  }, [selectedId])

  const fetchTracking = useCallback(async (id) => {
    if (!id) {
      setTracking(null)
      return
    }
    try {
      const data = await orderService.track(id)
      const snapshot = data.tracking || data
      if (snapshot && String(snapshot.orderId) === String(id)) setTracking(snapshot)
    } catch {
      // Keep the previous snapshot; the order payload still has locations.
    }
  }, [])

  const load = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true)
      try {
        const res = await riderService.activeDelivery()
        const list = (res.orders || []).filter((order) => ACTIVE_STATUSES.includes(order.status))
        setOrders(list)
        let nextId = selectedIdRef.current
        if (!nextId || !list.some((order) => String(order.id) === String(nextId))) {
          const focused = focusRef.current && list.find((order) => String(order.id) === String(focusRef.current))
          nextId = focused?.id || list[0]?.id || null
        }
        if (nextId !== selectedIdRef.current) {
          selectedIdRef.current = nextId
          setSelectedId(nextId)
        }
        if (nextId) await fetchTracking(nextId)
        else {
          setTracking(null)
          setActionError('')
        }
        setLastSync(new Date())
        setError('')
      } catch (err) {
        if (!silent) setError(err.message || 'Could not load your active deliveries.')
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [fetchTracking],
  )

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load({ silent: true })
    }, 6000)
    return () => window.clearInterval(timer)
  }, [load])

  useEffect(() => {
    if (selectedId) void fetchTracking(selectedId)
  }, [selectedId, fetchTracking])

  const selected = useMemo(
    () => orders.find((order) => String(order.id) === String(selectedId)) || orders[0] || null,
    [orders, selectedId],
  )
  const snapshot = tracking && selected && String(tracking.orderId) === String(selected.id) ? tracking : null

  if (loading && !selected) {
    return (
      <div>
        <PageHeader eyebrow="Rider · Active delivery" title="Active delivery" subtitle="Loading your assigned deliveries…" />
        <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
          <Skeleton className="h-[520px] rounded-2xl" />
          <div className="space-y-4">
            <Skeleton className="h-56 rounded-2xl" />
            <Skeleton className="h-40 rounded-2xl" />
          </div>
        </div>
      </div>
    )
  }

  if (error && !orders.length) {
    return (
      <div>
        <PageHeader eyebrow="Rider · Active delivery" title="Active delivery" subtitle="Pickup, route and status updates for your assigned orders." />
        <ErrorState title="Active delivery unavailable" message={error} onRetry={() => load()} />
      </div>
    )
  }

  if (!selected) {
    return (
      <div>
        <PageHeader
          eyebrow="Rider · Active delivery"
          title="Active delivery"
          subtitle="Pickup, route and status updates for your assigned orders."
          actions={
            <Link to="/rider/offers" className="btn btn-primary">
              <Radio size={16} /> View available offers
            </Link>
          }
        />
        <div className="card">
          <EmptyState
            icon={Bike}
            title="No active delivery"
            description="You do not have any assigned order to pick up or deliver right now. Accept a nearby offer and it will open in this workspace with the full route."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link to="/rider/offers" className="btn btn-primary">
                  <Radio size={16} /> Available offers
                </Link>
                <Link to="/rider" className="btn btn-secondary">
                  Back to overview
                </Link>
              </div>
            }
          />
        </div>
      </div>
    )
  }

  const status = selected.status
  const isPickup = status === 'READY'
  const customer = selected.customer
  const restaurant = selected.restaurant
  const restaurantLoc = toLatLng(restaurant?.location) || toLatLng(snapshot?.restaurantLocation)
  const riderLoc = toLatLng(selected.rider?.location) || toLatLng(snapshot?.riderLocation)
  const destinationLoc = toLatLng(selected.deliveryLocation) || toLatLng(snapshot?.customerLocation)
  const riderLastPing = snapshot?.riderLastLocationUpdate || selected.rider?.lastLocationUpdate || null

  let route = (snapshot?.route || []).map(toLatLng).filter(Boolean)
  if (route.length < 2) {
    if (isPickup && riderLoc && restaurantLoc && destinationLoc) route = [riderLoc, restaurantLoc, destinationLoc]
    else if (isPickup && restaurantLoc && destinationLoc) route = [restaurantLoc, destinationLoc]
    else if (riderLoc && destinationLoc) route = [riderLoc, destinationLoc]
    else if (restaurantLoc && destinationLoc) route = [restaurantLoc, destinationLoc]
  }

  const markers = []
  if (restaurantLoc) {
    markers.push({
      id: 'restaurant',
      type: 'restaurant',
      position: restaurantLoc,
      title: `${restaurant?.name || 'Restaurant'} · pickup`,
      description: restaurant?.address || 'Pickup kitchen',
      popup: (
        <div>
          <strong>{restaurant?.name || 'Pickup kitchen'}</strong>
          <div style={{ marginTop: 3 }}>{restaurant?.address}</div>
        </div>
      ),
    })
  }
  if (riderLoc) {
    markers.push({
      id: 'rider',
      type: 'rider',
      position: riderLoc,
      title: 'Your live location',
      description: 'Shares every 5 seconds while online',
      pulse: true,
      popup: (
        <div>
          <strong>Your location</strong>
          <div style={{ marginTop: 3 }}>{riderLoc.lat.toFixed(5)}, {riderLoc.lng.toFixed(5)}</div>
        </div>
      ),
    })
  }
  if (destinationLoc) {
    markers.push({
      id: 'destination',
      type: 'destination',
      position: destinationLoc,
      title: `${customer?.name || 'Customer'} · drop-off`,
      description: selected.deliveryAddress,
      popup: (
        <div>
          <strong>Drop-off</strong>
          <div style={{ marginTop: 3 }}>{selected.deliveryAddress}</div>
        </div>
      ),
    })
  }

  const navOrigin = riderLoc || (isPickup ? restaurantLoc : restaurantLoc)
  const navDestination = isPickup ? restaurantLoc : destinationLoc
  const navLink = navOrigin && navDestination ? directionsUrl(navOrigin, navDestination) : null
  const distanceToShow = snapshot?.remainingDistanceKm
  const etaToShow = snapshot?.etaMinutes
  const targetPhone = isPickup ? restaurant?.phone : customer?.phone
  const targetName = isPickup ? restaurant?.name || 'the restaurant' : customer?.name || 'the customer'
  const targetAddress = isPickup ? restaurant?.address || 'Restaurant address' : selected.deliveryAddress

  const updateStatus = async (next) => {
    if (!selected || busyAction) return
    setBusyAction(next)
    setActionError('')
    try {
      await orderService.updateStatus(selected.id, next)
      toast.success(
        next === 'PICKED_UP'
          ? 'Pickup confirmed. Navigate to the customer and deliver safely.'
          : 'Delivery completed. Your capacity slot is now free.',
      )
      await load({ silent: true })
    } catch (err) {
      const message = err.message || 'Could not update the delivery status.'
      setActionError(message)
      toast.error(message)
      await load({ silent: true })
    } finally {
      setBusyAction('')
    }
  }

  const refresh = async () => {
    setRefreshing(true)
    await load({ silent: true })
    setRefreshing(false)
  }

  const selectOrder = (id) => {
    selectedIdRef.current = id
    setSelectedId(id)
    setActionError('')
    setTracking(null)
  }

  const fitKey = `${selected.id}:${status}:${riderLoc ? 'r-live' : 'r-none'}`
  const mapCenter = destinationLoc || restaurantLoc || riderLoc || { lat: 9.9252, lng: 78.1198 }

  return (
    <div>
      <PageHeader
        eyebrow="Rider · Active delivery"
        title="Active delivery"
        subtitle="Follow the route, contact the kitchen or customer, and update the order status at each step. Positions refresh automatically every few seconds."
        actions={
          <>
            <button type="button" onClick={refresh} disabled={refreshing} className="btn btn-secondary">
              <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link to="/rider/offers" className="btn btn-primary">
              <Radio size={16} /> View offers
            </Link>
          </>
        }
      />

      {orders.length > 1 && (
        <div className="mb-5">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Your active orders ({orders.length})</p>
          <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {orders.map((order) => (
              <button
                key={order.id}
                type="button"
                onClick={() => selectOrder(order.id)}
                className={`flex shrink-0 items-center gap-2 rounded-2xl border px-4 py-2.5 text-left text-xs font-bold transition ${
                  String(order.id) === String(selected.id)
                    ? 'border-tomato-500 bg-tomato-50 text-tomato-700 shadow-[inset_0_0_0_1px_rgba(229,57,53,0.15)] dark:bg-tomato-500/10 dark:text-tomato-200'
                    : 'border-line bg-[var(--surface)] text-muted hover:border-tomato-300 hover:text-main'
                }`}
              >
                <span className="font-mono">#{shortId(order.id)}</span>
                <span>{order.customer?.name || order.restaurant?.name}</span>
                <StatusBadge status={order.status} size="xs" dot={false} />
              </button>
            ))}
          </div>
        </div>
      )}

      {profile && profile.availability !== 'online' && (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
          <p className="inline-flex items-start gap-2.5">
            <WifiOff size={17} className="mt-0.5 shrink-0" />
            <span>
              <strong>You are offline.</strong> Customers will not see your location move while you deliver. Go online so Tomato receives your location every 5
              seconds.
            </span>
          </p>
          <Link to="/rider" className="btn btn-primary btn-sm shrink-0">
            Go online <ArrowRight size={14} />
          </Link>
        </div>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[1.5fr_1fr]">
        {/* LEFT: MAP + DETAILS */}
        <div className="min-w-0 space-y-6">
          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div className="min-w-0">
                <p className="font-mono text-[11px] font-bold text-tomato-600 dark:text-tomato-300">Order #{shortId(selected.id)}</p>
                <h2 className="mt-0.5 truncate font-display text-lg font-bold text-main">
                  {restaurant?.name || 'Restaurant'} → {customer?.name || 'Customer'}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={status} />
                <StatusBadge status={selected.paymentStatus} size="xs" dot={false} />
              </div>
            </div>
            <Map
              height="390px"
              center={mapCenter}
              zoom={14}
              markers={markers}
              route={route}
              fitKey={fitKey}
              className="rounded-none border-0 border-b border-line"
            />
            {!riderLoc && (
              <div className="border-b border-line bg-[var(--surface-2)] px-5 py-3 text-[11px] leading-5 text-muted">
                Your live location is not available yet. Go online from the overview and allow location access so the route and customer tracking can update.
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 sm:p-5">
              <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">{isPickup ? 'Remaining route' : 'Distance to customer'}</p>
                <p className="mt-1 inline-flex items-center gap-1.5 font-display text-base font-bold text-main">
                  <Route size={14} className="text-tomato-500" />
                  {distanceToShow !== undefined && distanceToShow !== null ? `${distanceToShow} km` : '—'}
                </p>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">ETA to finish</p>
                <p className="mt-1 inline-flex items-center gap-1.5 font-display text-base font-bold text-main">
                  <Timer size={14} className="text-amber-500" />
                  {etaToShow ? `~${etaToShow} min` : '—'}
                </p>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Your last ping</p>
                <p className="mt-1 font-display text-base font-bold text-main">{riderLastPing ? timeAgo(riderLastPing) : '—'}</p>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Your load</p>
                <p className="mt-1 font-display text-base font-bold text-main">
                  {selected.rider?.activeOrders ?? '—'} / {selected.rider?.capacity ?? '—'}
                </p>
              </div>
            </div>
            <p className="border-t border-line px-5 py-3 text-[11px] leading-5 text-muted">
              ETA and distance are straight-line estimates at an assumed average speed. They do not include live traffic. Last synced {lastSync ? formatTime(lastSync) : '—'}.
            </p>
          </section>

          {/* ORDER ITEMS */}
          <section className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-tomato-50 text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300">
                  <Utensils size={19} />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-main">Order to {isPickup ? 'collect' : 'deliver'}</h2>
                  <p className="text-xs text-muted">{selected.items?.reduce((sum, item) => sum + item.quantity, 0) || 0} item(s) · check the packed bag at pickup</p>
                </div>
              </div>
              <span className="font-display text-lg font-extrabold text-main">{formatCurrency(selected.total, selected.currency)}</span>
            </div>
            <div className="mt-4 divide-y divide-[var(--line)]">
              {(selected.items || []).map((item, index) => (
                <div key={`${item.name}-${index}`} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                  <p className="min-w-0 truncate text-main">
                    <span className="font-bold text-tomato-500">{item.quantity}×</span> {item.name}
                  </p>
                  <span className="shrink-0 text-xs text-muted">{formatCurrency(item.price * item.quantity)}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-3.5 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Store size={13} /> Pickup: {restaurant?.name || 'Restaurant'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={13} /> Drop: {selected.deliveryAddress}
              </span>
            </div>
          </section>
        </div>

        {/* RIGHT: CURRENT STOP + STATUS UPDATE */}
        <div className="space-y-5">
          <section className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-main">{isPickup ? 'Next stop: pickup' : 'Next stop: drop-off'}</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[10px] font-bold text-muted">
                {isPickup ? 'Step 1 of 2' : 'Step 2 of 2'}
              </span>
            </div>

            <div className={`mt-4 rounded-2xl border p-4 ${isPickup ? 'border-tomato-200 bg-tomato-50/70 dark:border-tomato-500/25 dark:bg-tomato-500/[0.07]' : 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/25 dark:bg-emerald-500/[0.07]'}`}>
              <div className="flex items-start gap-3.5">
                <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-white ${isPickup ? 'bg-tomato-500 shadow-glow' : 'bg-emerald-500 shadow-[0_10px_26px_-10px_rgba(22,163,74,0.8)]'}`}>
                  {isPickup ? <Store size={22} /> : <MapPin size={22} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">{isPickup ? 'Pick up the packed order from' : 'Hand the order to'}</p>
                  <h3 className="mt-0.5 font-display text-lg font-bold leading-snug text-main">{targetName}</h3>
                  <p className="mt-1 text-sm leading-6 text-muted">{targetAddress}</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {targetPhone && (
                  <a href={`tel:${targetPhone}`} className="btn btn-secondary bg-white/80 btn-sm dark:bg-transparent">
                    <Phone size={14} /> Call {isPickup ? 'kitchen' : 'customer'} · {targetPhone}
                  </a>
                )}
                {navLink && (
                  <a href={navLink} target="_blank" rel="noreferrer" className="btn btn-secondary bg-white/80 btn-sm dark:bg-transparent">
                    <Navigation size={14} /> Open route in Google Maps
                  </a>
                )}
              </div>
            </div>

            <div className="mt-4 space-y-3 rounded-2xl bg-[var(--surface-2)] p-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--surface)] text-muted shadow-sm">
                  {isPickup ? <MapPin size={14} /> : <Store size={14} />}
                </span>
                <div className="min-w-0 text-xs leading-5">
                  <p className="font-bold text-main">{isPickup ? `Then deliver to ${customer?.name || 'the customer'}` : `Picked up from ${restaurant?.name || 'the restaurant'}`}</p>
                  <p className="mt-0.5 text-muted">{isPickup ? selected.deliveryAddress : restaurant?.address || 'Kitchen address'}</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--surface)] text-amber-500 shadow-sm">
                  <Timer size={14} />
                </span>
                <div className="min-w-0 text-xs leading-5">
                  <p className="font-bold text-main">Navigation information</p>
                  <p className="mt-0.5 text-muted">
                    {distanceToShow !== undefined && distanceToShow !== null ? `${distanceToShow} km remaining` : 'Distance will be calculated once your location is known'}
                    {etaToShow ? ` · about ${etaToShow} min estimated` : ''}. ETA is an estimate only; follow real road conditions and traffic.
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold text-main">Update delivery status</h2>
            <p className="mt-1 text-xs leading-5 text-muted">
              {isPickup
                ? 'Collect the order from the kitchen, verify the items, then confirm pickup. The customer will see that you are on the way.'
                : 'Hand over the order to the customer, then confirm delivery. One capacity slot is released immediately.'}
            </p>

            {actionError && (
              <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <p className="leading-5">{actionError}</p>
              </div>
            )}

            {isPickup ? (
              <button
                type="button"
                onClick={() => updateStatus('PICKED_UP')}
                disabled={Boolean(busyAction)}
                className="btn btn-primary btn-lg mt-4 w-full"
              >
                {busyAction === 'PICKED_UP' ? <Spinner size={17} /> : <PackageCheck size={18} />}
                {busyAction === 'PICKED_UP' ? 'Confirming pickup…' : 'Confirm pickup · Mark picked up'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => updateStatus('DELIVERED')}
                disabled={Boolean(busyAction)}
                className="btn btn-lg mt-4 w-full bg-emerald-600 text-white shadow-[0_12px_28px_-12px_rgba(22,163,74,0.8)] hover:bg-emerald-700"
              >
                {busyAction === 'DELIVERED' ? <Spinner size={17} /> : <CheckCircle2 size={18} />}
                {busyAction === 'DELIVERED' ? 'Completing delivery…' : 'Confirm delivery · Mark delivered'}
              </button>
            )}

            <div className="mt-4 grid gap-2.5 text-[11px] leading-5 text-muted">
              <p className="flex items-start gap-2">
                <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-500" />
                Status changes are validated by the backend. Illegal transitions are rejected.
              </p>
              <p className="flex items-start gap-2">
                <Clock3 size={14} className="mt-0.5 shrink-0 text-tomato-500" />
                This workspace refreshes automatically. Keep the overview tab open so location pings continue every 5 seconds.
              </p>
              <p className="flex items-start gap-2">
                <Bike size={14} className="mt-0.5 shrink-0 text-tomato-500" />
                You can hold up to {selected.rider?.capacity ?? 'your'} active deliveries. Accepting more than capacity is blocked by the server.
              </p>
            </div>
          </section>

          {customer && (
            <section className="card p-5 sm:p-6">
              <h2 className="font-display text-base font-bold text-main">Customer contact</h2>
              <div className="mt-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-main">{customer.name}</p>
                  <p className="mt-0.5 truncate text-xs text-muted">{customer.phone || customer.email || 'No contact details'}</p>
                </div>
                {customer.phone && (
                  <a href={`tel:${customer.phone}`} className="btn btn-secondary btn-sm shrink-0">
                    <Phone size={13} /> Call
                  </a>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
