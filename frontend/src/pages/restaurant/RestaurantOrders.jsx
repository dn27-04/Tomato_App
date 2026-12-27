import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Bike,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Eye,
  History,
  MapPin,
  PackageCheck,
  RefreshCw,
  Search,
  Store,
  Timer,
  Trash2,
  Utensils,
  X,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import Pagination from '../../components/Pagination'
import Modal from '../../components/Modal'
import Map from '../../components/Map'
import { EmptyState, ErrorState, Skeleton, Spinner, TableSkeleton } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import { useTracking } from '../../hooks/useTracking'
import orderService from '../../services/orderService'
import { formatCurrency, formatDateTime, shortId, timeAgo } from '../../utils/format'
import { toLatLng } from '../../utils/geo'

const LIMIT = 10
const CANCELABLE = ['PLACED', 'ACCEPTED', 'READY']
const LIVE_TABS = [
  { value: '', label: 'All orders' },
  { value: 'PLACED', label: 'Placed' },
  { value: 'ACCEPTED', label: 'Preparing' },
  { value: 'READY', label: 'Ready' },
  { value: 'PICKED_UP', label: 'Picked up' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'CANCELLED', label: 'Cancelled' },
]
const HISTORY_TABS = [
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: '', label: 'All orders' },
]
const DISPATCH_LABELS = {
  idle: 'Waiting to be queued',
  waiting: 'Searching for the nearest available rider',
  offered: 'Offer sent — waiting for rider response',
  assigned: 'Rider assigned',
  exhausted: 'Dispatch attempts exhausted — needs attention',
}

function nextStatusAction(order) {
  if (!order) return null
  if (order.status === 'PLACED' && order.paymentStatus === 'paid') {
    return { label: 'Accept order', next: 'ACCEPTED' }
  }
  if (order.status === 'ACCEPTED') {
    return { label: 'Mark as READY', next: 'READY' }
  }
  return null
}

function DeliveryStatusModal({ order, onClose }) {
  const [snapshot, setSnapshot] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    orderService
      .track(order.id)
      .then((data) => {
        if (active) setSnapshot(data.tracking || data)
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load delivery status.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [order.id, reloadKey])

  const restaurantLoc = toLatLng(snapshot?.restaurantLocation) || toLatLng(snapshot?.restaurant?.location) || toLatLng(order.restaurant?.location)
  const riderLoc = toLatLng(snapshot?.riderLocation) || toLatLng(snapshot?.rider?.location) || toLatLng(order.rider?.location)
  const destinationLoc = toLatLng(snapshot?.customerLocation) || toLatLng(order.deliveryLocation)
  const rider = snapshot?.rider || order.rider || null
  const status = snapshot?.status || order.status
  const lastUpdate = snapshot?.riderLastLocationUpdate || rider?.lastLocationUpdate
  const ageSeconds = lastUpdate ? Math.max(0, Math.round((Date.now() - new Date(lastUpdate).getTime()) / 1000)) : null
  const stale = Boolean(rider && (ageSeconds === null || ageSeconds > 60))
  const dispatchStatus = snapshot?.order?.dispatchStatus || order.dispatchStatus

  let route = (snapshot?.route || []).map(toLatLng).filter(Boolean)
  if (route.length < 2) {
    if (riderLoc && restaurantLoc && destinationLoc && status === 'READY') route = [riderLoc, restaurantLoc, destinationLoc]
    else if (restaurantLoc && destinationLoc) route = [restaurantLoc, destinationLoc]
  }
  const markers = []
  if (restaurantLoc) markers.push({ id: 'restaurant', type: 'restaurant', position: restaurantLoc, title: 'Your kitchen', description: order.restaurant?.name })
  if (riderLoc) markers.push({ id: 'rider', type: 'rider', position: riderLoc, title: `${rider?.name || 'Rider'} (live)`, description: 'Rider current location', pulse: status !== 'DELIVERED' })
  if (destinationLoc) markers.push({ id: 'destination', type: 'destination', position: destinationLoc, title: 'Customer address', description: order.deliveryAddress })
  const center = restaurantLoc || destinationLoc || { lat: 9.9252, lng: 1198 ? 78.1198 : 78.1198 }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Delivery status · #${shortId(order.id)}`}
      subtitle={`${order.customer?.name || 'Customer'} · ${order.deliveryAddress || ''}`}
      size="lg"
      footer={
        <>
          <button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={loading} className="btn btn-secondary">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh status
          </button>
          <button type="button" onClick={onClose} className="btn btn-primary">
            Close
          </button>
        </>
      }
    >
      {error ? (
        <ErrorState title="Delivery status unavailable" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
      ) : loading && !snapshot ? (
        <div className="space-y-4">
          <Skeleton className="h-[280px] w-full rounded-2xl" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-16 rounded-xl" />
            ))}
          </div>
        </div>
      ) : snapshot ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={status} label={status === 'ACCEPTED' ? 'Preparing' : undefined} size="xs" />
            <StatusBadge status={order.paymentStatus} size="xs" dot={false} />
            <span className="text-[11px] text-muted">ETA values are estimates based on distance and an assumed average speed.</span>
          </div>
          <Map
            height="290px"
            center={center}
            zoom={14}
            markers={markers}
            route={route}
            fitKey={`${order.id}:${rider ? 'rider' : 'waiting'}:${status}`}
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Assigned rider</p>
              <p className="mt-1 truncate text-sm font-bold text-main">{rider?.name || 'Not assigned yet'}</p>
              {rider?.phone && <p className="mt-0.5 text-[11px] text-muted">{rider.phone}</p>}
            </div>
            <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Last rider ping</p>
              <p className={`mt-1 text-sm font-bold ${stale ? 'text-amber-600 dark:text-amber-400' : 'text-main'}`}>
                {lastUpdate ? timeAgo(lastUpdate) : 'No ping yet'}
              </p>
              {lastUpdate && <p className="mt-0.5 text-[11px] text-muted">{formatDateTime(lastUpdate)}</p>}
            </div>
            <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Estimated arrival</p>
              <p className="mt-1 text-sm font-bold text-main">{snapshot.etaMinutes ? `~${snapshot.etaMinutes} min` : status === 'DELIVERED' ? 'Delivered' : '—'}</p>
              <p className="mt-0.5 text-[11px] text-muted">
                {snapshot.remainingDistanceKm ? `${snapshot.remainingDistanceKm} km remaining` : 'Estimate only'}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Dispatch state</p>
              <p className="mt-1 text-xs font-bold leading-4 text-main">{DISPATCH_LABELS[dispatchStatus] || 'Not dispatching yet'}</p>
            </div>
          </div>
          {stale && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[11px] leading-5 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
              The rider has not sent a location update in the last 60 seconds. The marker shows the last known position and may be outdated.
            </p>
          )}
        </div>
      ) : null}
    </Modal>
  )
}

export default function RestaurantOrders({ historyMode = false }) {
  const toast = useToast()
  const { socket } = useTracking()
  const [status, setStatus] = useState(historyMode ? 'DELIVERED' : '')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [orders, setOrders] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [actionId, setActionId] = useState('')

  // Detail modal
  const [detailId, setDetailId] = useState(null)
  const [detailOrder, setDetailOrder] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [detailReloadKey, setDetailReloadKey] = useState(0)
  const [modalActionError, setModalActionError] = useState('')
  const [showCancel, setShowCancel] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [deliveryOrder, setDeliveryOrder] = useState(null)
  const reloadTimer = useRef(null)

  const tabs = historyMode ? HISTORY_TABS : LIVE_TABS

  // Reset filters when switching between Orders and Order History.
  useEffect(() => {
    setStatus(historyMode ? 'DELIVERED' : '')
    setSearch('')
    setSearchInput('')
    setPage(1)
  }, [historyMode])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { page, limit: LIMIT, sort: 'newest' }
      if (status) params.status = status
      if (search) params.search = search
      const data = await orderService.list(params)
      setOrders(data.orders || [])
      const pagination = data.pagination || {}
      setTotal(pagination.total ?? data.total ?? 0)
      setPages(pagination.pages ?? Math.max(1, Math.ceil((pagination.total ?? data.total ?? 0) / LIMIT)))
    } catch (err) {
      setError(err.message || 'Could not load orders.')
    } finally {
      setLoading(false)
    }
  }, [page, status, search, reloadKey])

  useEffect(() => {
    void load()
  }, [load])

  const refreshDetail = useCallback(async (id) => {
    try {
      const data = await orderService.get(id)
      setDetailOrder(data.order)
    } catch {
      // Keep the currently displayed detail if a background refresh fails.
    }
  }, [])

  useEffect(() => {
    if (!detailId) {
      setDetailOrder(null)
      setDetailError('')
      return
    }
    let active = true
    setDetailLoading(true)
    setDetailError('')
    setShowCancel(false)
    setCancelReason('')
    setModalActionError('')
    orderService
      .get(detailId)
      .then((data) => {
        if (active) setDetailOrder(data.order)
      })
      .catch((err) => {
        if (active) {
          setDetailError(err.message || 'Could not load this order.')
          setDetailOrder(null)
        }
      })
      .finally(() => {
        if (active) setDetailLoading(false)
      })
    return () => {
      active = false
    }
  }, [detailId, detailReloadKey])

  // Real-time kitchen notifications and list refresh.
  useEffect(() => {
    if (!socket) return undefined
    const handleEvent = (payload) => {
      const order = payload?.order
      if (payload?.type === 'new_order' && order) {
        toast.info(`New order #${shortId(order.id)} received from ${order.customer?.name || 'a customer'}. Waiting for payment confirmation.`)
      } else if (payload?.type === 'payment_update' && order && /paid|succeed|success/i.test(String(payload.eventType || ''))) {
        toast.success(`Payment confirmed for order #${shortId(order.id)}. It is ready to accept.`)
      }
      if (detailId && order && String(order.id) === String(detailId)) {
        void refreshDetail(detailId)
      }
      window.clearTimeout(reloadTimer.current)
      reloadTimer.current = window.setTimeout(() => setReloadKey((value) => value + 1), 350)
    }
    socket.on('restaurant:order', handleEvent)
    return () => {
      socket.off('restaurant:order', handleEvent)
      window.clearTimeout(reloadTimer.current)
    }
  }, [socket, toast, detailId, refreshDetail])

  const selectStatus = (value) => {
    setStatus(value)
    setPage(1)
  }

  const submitSearch = (event) => {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  const hasFilters = Boolean(status || search)

  const clearFilters = () => {
    setStatus(historyMode ? 'DELIVERED' : '')
    setSearch('')
    setSearchInput('')
    setPage(1)
  }

  const openDetail = (id) => {
    setDetailId(id)
    setDetailOrder(null)
    setDetailError('')
    setReloadKey((value) => value + 1)
  }

  const closeDetail = useCallback(() => {
    if (cancelling) return
    setDetailId(null)
    setDetailOrder(null)
    setShowCancel(false)
    setModalActionError('')
  }, [cancelling])

  const runStatusAction = async (order, next) => {
    if (!order) return
    setActionId(`${order.id}:${next}`)
    setModalActionError('')
    try {
      const data = await orderService.updateStatus(order.id, next)
      toast.success(
        next === 'READY'
          ? `Order #${shortId(order.id)} is READY. The nearest available rider is being requested asynchronously.`
          : `Order #${shortId(order.id)} accepted. Start preparing it for the customer.`,
      )
      if (data.order) {
        setDetailOrder((current) => (current && String(current.id) === String(order.id) ? data.order : current))
      }
      setReloadKey((value) => value + 1)
      setDetailReloadKey((value) => value + 1)
    } catch (err) {
      setModalActionError(err.message || 'Could not update this order.')
      toast.error(err.message || 'Could not update this order.')
    } finally {
      setActionId('')
    }
  }

  const confirmCancel = async () => {
    if (!detailOrder) return
    setCancelling(true)
    setModalActionError('')
    try {
      await orderService.cancel(detailOrder.id, cancelReason.trim() || 'Cancelled by restaurant')
      toast.success(`Order #${shortId(detailOrder.id)} cancelled.`)
      setCancelling(false)
      setDetailId(null)
      setDetailOrder(null)
      setShowCancel(false)
      setCancelReason('')
      setReloadKey((value) => value + 1)
    } catch (err) {
      setCancelling(false)
      setModalActionError(err.message || 'This order cannot be cancelled.')
    }
  }

  const detailAction = nextStatusAction(detailOrder)
  const detailCancelable = detailOrder && CANCELABLE.includes(detailOrder.status)
  const activeTabLabel = tabs.find((tab) => tab.value === status)?.label || 'orders'

  return (
    <div>
      <PageHeader
        eyebrow={historyMode ? 'Restaurant · History' : 'Restaurant · Live orders'}
        title={historyMode ? 'Order history' : 'Orders'}
        subtitle={
          historyMode
            ? 'Completed and cancelled orders for your kitchen, with full items, payment state and timings.'
            : 'Paid orders arrive here in real time. Accept, mark READY to trigger automatic rider dispatch, and watch delivery status.'
        }
        actions={
          <>
            <button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={loading} className="btn btn-secondary">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link to="/restaurant/menu" className="btn btn-primary">
              <Utensils size={16} /> Manage menu
            </Link>
          </>
        }
      />

      <div className="card mb-5 p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {tabs.map((tab) => (
              <button
                key={tab.value || 'all'}
                type="button"
                onClick={() => selectStatus(tab.value)}
                className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                  status === tab.value
                    ? 'border-tomato-500 bg-tomato-500 text-white shadow-glow'
                    : 'border-line bg-[var(--surface)] text-muted hover:border-tomato-300 hover:text-main'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <form onSubmit={submitSearch} className="relative w-full xl:w-80">
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search order ID, customer or address…"
              className="input pl-9 pr-20"
              aria-label="Search orders"
            />
            <button type="submit" className="btn btn-secondary btn-sm absolute right-1.5 top-1/2 -translate-y-1/2">
              Search
            </button>
          </form>
        </div>
        {hasFilters && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-muted">
            <span>Filters:</span>
            {status && status !== (historyMode ? 'DELIVERED' : '') && (
              <button type="button" onClick={() => selectStatus(historyMode ? 'DELIVERED' : '')} className="chip">
                {activeTabLabel} <X size={12} />
              </button>
            )}
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  setSearchInput('')
                  setPage(1)
                }}
                className="chip"
              >
                “{search}” <X size={12} />
              </button>
            )}
            {search && (
              <button type="button" onClick={clearFilters} className="ml-auto font-bold text-tomato-500 hover:underline">
                Clear search
              </button>
            )}
          </div>
        )}
      </div>

      {error ? (
        <ErrorState title="Orders could not be loaded" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
      ) : loading ? (
        <TableSkeleton rows={6} cols={9} />
      ) : orders.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={historyMode ? History : ClipboardList}
            title={historyMode ? 'No orders in this history view' : hasFilters ? 'No orders match these filters' : 'No orders yet'}
            description={
              hasFilters
                ? 'Try another status or clear the search to see more orders.'
                : historyMode
                  ? 'Delivered and cancelled orders will be kept here for your records.'
                  : 'When customers place orders, they will appear here instantly with live payment and kitchen status.'
            }
            action={
              hasFilters ? (
                <button type="button" onClick={clearFilters} className="btn btn-secondary">
                  Reset filters
                </button>
              ) : (
                <Link to="/restaurant/menu" className="btn btn-primary">
                  <Utensils size={16} /> Review your menu
                </Link>
              )
            }
          />
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <p>
              <strong className="text-main">{total}</strong> order{total === 1 ? '' : 's'} · {activeTabLabel}
            </p>
            <p className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Live kitchen updates connected
            </p>
          </div>

          <div className="table-shell">
            <div className="scroll-thin overflow-x-auto">
              <table className="table-base min-w-[1080px]">
                <thead>
                  <tr>
                    <th>Order ID</th>
                    <th>Customer</th>
                    <th>Food items</th>
                    <th>Qty</th>
                    <th>Total</th>
                    <th>Payment status</th>
                    <th>Order status</th>
                    <th>Created time</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => {
                    const action = nextStatusAction(order)
                    const pendingPayment = order.status === 'PLACED' && order.paymentStatus !== 'paid'
                    const itemCount = (order.items || []).reduce((sum, item) => sum + item.quantity, 0)
                    const busy = action && actionId === `${order.id}:${action.next}`
                    return (
                      <tr key={order.id}>
                        <td>
                          <Link
                            to={order.status === 'DELIVERED' || order.status === 'CANCELLED' ? `/restaurant/history` : `/restaurant/orders`}
                            onClick={(event) => {
                              event.preventDefault()
                              openDetail(order.id)
                            }}
                            className="font-mono text-xs font-bold text-tomato-600 hover:underline dark:text-tomato-300"
                          >
                            #{shortId(order.id)}
                          </Link>
                          <span className="mt-0.5 block text-[10px] text-muted">{formatDateTime(order.createdAt)}</span>
                        </td>
                        <td>
                          <span className="block max-w-[150px] truncate text-xs font-bold text-main">{order.customer?.name || 'Customer'}</span>
                          <span className="mt-0.5 block max-w-[150px] truncate text-[11px] text-muted">{order.customer?.phone || order.customer?.email || '—'}</span>
                        </td>
                        <td>
                          <div className="max-w-[220px] space-y-0.5">
                            {(order.items || []).slice(0, 2).map((item, index) => (
                              <p key={`${item.name}-${index}`} className="truncate text-xs text-main">
                                <span className="font-bold text-tomato-500">{item.quantity}×</span> {item.name}
                              </p>
                            ))}
                            {(order.items || []).length > 2 && (
                              <p className="text-[10px] font-semibold text-muted">+{(order.items || []).length - 2} more item(s)</p>
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap text-xs font-semibold text-main">{itemCount}</td>
                        <td className="whitespace-nowrap font-display text-sm font-extrabold text-main">{formatCurrency(order.total, order.currency)}</td>
                        <td>
                          <StatusBadge status={order.paymentStatus} size="xs" dot={false} />
                        </td>
                        <td>
                          <StatusBadge status={order.status} label={order.status === 'ACCEPTED' ? 'Preparing' : undefined} size="xs" />
                          {order.status === 'READY' && (
                            <span className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-muted">
                              {order.riderId ? <Bike size={11} className="text-emerald-500" /> : <Timer size={11} className="text-amber-500" />}
                              {order.riderId ? `Rider: ${order.rider?.name || 'assigned'}` : order.dispatchStatus === 'exhausted' ? 'Dispatch needs retry' : 'Finding rider…'}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-xs text-muted">{formatDateTime(order.createdAt)}</td>
                        <td>
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button type="button" onClick={() => openDetail(order.id)} className="btn btn-secondary btn-sm">
                              <Eye size={13} /> View
                            </button>
                            {action && (
                              <button
                                type="button"
                                onClick={() => runStatusAction(order, action.next)}
                                disabled={busy || actionId.startsWith(`${order.id}:`)}
                                className="btn btn-primary btn-sm"
                              >
                                {busy ? <Spinner size={13} /> : action.next === 'READY' ? <PackageCheck size={13} /> : <CheckCircle2 size={13} />}
                                {busy ? 'Updating…' : action.label}
                              </button>
                            )}
                            {pendingPayment && (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1.5 text-[10px] font-bold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                                <Clock3 size={11} /> Awaiting payment
                              </span>
                            )}
                            {(order.status === 'READY' || order.status === 'PICKED_UP') && (
                              <button type="button" onClick={() => setDeliveryOrder(order)} className="btn btn-secondary btn-sm">
                                <Bike size={13} /> Delivery status
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <Pagination page={page} pages={pages} total={total} limit={LIMIT} onPageChange={setPage} />
        </>
      )}

      {/* ORDER DETAIL MODAL */}
      <Modal
        open={Boolean(detailId)}
        onClose={closeDetail}
        title={detailOrder ? `Order #${shortId(detailOrder.id)}` : 'Order details'}
        subtitle={
          detailOrder
            ? `${detailOrder.customer?.name || 'Customer'} · placed ${formatDateTime(detailOrder.createdAt, { year: true })}`
            : `Order #${shortId(detailId || '')}`
        }
        size="lg"
        footer={
          <>
            {detailOrder && detailCancelable && !showCancel && (
              <button type="button" onClick={() => setShowCancel(true)} className="btn btn-ghost mr-auto text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10">
                <Trash2 size={14} /> Cancel order
              </button>
            )}
            <button type="button" onClick={closeDetail} disabled={cancelling} className="btn btn-secondary">
              Close
            </button>
            {detailOrder && detailAction && (
              <button
                type="button"
                onClick={() => runStatusAction(detailOrder, detailAction.next)}
                disabled={actionId.startsWith(`${detailOrder.id}:`)}
                className="btn btn-primary"
              >
                {actionId === `${detailOrder.id}:${detailAction.next}` ? (
                  <>
                    <Spinner size={15} /> Updating…
                  </>
                ) : detailAction.next === 'READY' ? (
                  <>
                    <PackageCheck size={15} /> {detailAction.label}
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={15} /> {detailAction.label}
                  </>
                )}
              </button>
            )}
          </>
        }
      >
        {detailLoading && !detailOrder ? (
          <div className="space-y-4">
            <Skeleton className="h-16 w-full rounded-2xl" />
            <Skeleton className="h-32 w-full rounded-2xl" />
            <Skeleton className="h-40 w-full rounded-2xl" />
          </div>
        ) : detailError ? (
          <ErrorState
            title="Order could not be loaded"
            message={detailError}
            onRetry={() => setDetailReloadKey((value) => value + 1)}
          />
        ) : detailOrder ? (
          <div className="space-y-5">
            {modalActionError && (
              <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <p className="leading-5">{modalActionError}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={detailOrder.status} label={detailOrder.status === 'ACCEPTED' ? 'Preparing' : undefined} />
              <StatusBadge status={detailOrder.paymentStatus} size="xs" dot={false} />
              {detailOrder.riderId && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-semibold text-main">
                  <Bike size={12} className="text-tomato-500" /> Rider: {detailOrder.rider?.name || 'assigned'}
                </span>
              )}
            </div>

            {detailOrder.status === 'PLACED' && detailOrder.paymentStatus !== 'paid' && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-xs leading-5 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                <Clock3 size={16} className="mt-0.5 shrink-0" />
                <p>
                  <strong>Payment is not confirmed yet.</strong> This order cannot be accepted or prepared until the signed payment webhook confirms the exact
                  stored total. Tomato will update this order automatically when payment succeeds.
                </p>
              </div>
            )}
            {detailOrder.status === 'READY' && (
              <div
                className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3.5 text-xs leading-5 ${
                  detailOrder.riderId
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200'
                    : 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-200'
                }`}
              >
                {detailOrder.riderId ? <Bike size={16} className="mt-0.5 shrink-0" /> : <Timer size={16} className="mt-0.5 shrink-0" />}
                <p>
                  {detailOrder.riderId ? (
                    <>
                      <strong>{detailOrder.rider?.name || 'A rider'} accepted this delivery.</strong>{' '}
                      {detailOrder.rider?.phone ? `Contact: ${detailOrder.rider.phone}. ` : ''}
                      Hand over the packed order and the rider will mark it picked up.
                    </>
                  ) : (
                    <>
                      <strong>Dispatch is running asynchronously.</strong> The nearest online rider with free capacity is offered this order first. Each offer
                      expires after 30 seconds and the next nearby rider is tried automatically.
                    </>
                  )}
                </p>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-[var(--surface-2)] p-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">Customer</p>
                <p className="mt-1.5 text-sm font-bold text-main">{detailOrder.customer?.name || 'Customer'}</p>
                {detailOrder.customer?.phone && <p className="mt-0.5 text-xs text-muted">{detailOrder.customer.phone}</p>}
                {detailOrder.customer?.email && <p className="mt-0.5 break-all text-xs text-muted">{detailOrder.customer.email}</p>}
              </div>
              <div className="rounded-2xl bg-[var(--surface-2)] p-4">
                <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted">
                  <MapPin size={12} /> Delivery address
                </p>
                <p className="mt-1.5 text-sm leading-6 text-main">{detailOrder.deliveryAddress}</p>
              </div>
            </div>

            <div>
              <h3 className="mb-2 font-display text-sm font-bold text-main">Items ordered</h3>
              <div className="overflow-hidden rounded-2xl border border-line">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th className="text-right">Qty</th>
                      <th className="text-right">Line total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detailOrder.items || []).map((item, index) => (
                      <tr key={`${item.name}-${index}`}>
                        <td className="font-semibold text-main">{item.name}</td>
                        <td className="text-right text-main">{item.quantity}</td>
                        <td className="text-right font-semibold text-main">{formatCurrency(item.price * item.quantity)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-3 ml-auto max-w-xs space-y-2 text-sm">
                <div className="flex justify-between text-muted">
                  <span>Subtotal</span>
                  <span className="font-semibold text-main">{formatCurrency(detailOrder.subtotal ?? detailOrder.total)}</span>
                </div>
                <div className="flex justify-between text-muted">
                  <span>Delivery fee</span>
                  <span className="font-semibold text-main">{Number(detailOrder.deliveryFee || 0) === 0 ? 'Free' : formatCurrency(detailOrder.deliveryFee)}</span>
                </div>
                <div className="flex justify-between text-muted">
                  <span>Taxes</span>
                  <span className="font-semibold text-main">{formatCurrency(detailOrder.tax || 0)}</span>
                </div>
                <div className="flex justify-between border-t border-line pt-2 font-display text-base font-extrabold text-main">
                  <span>Total</span>
                  <span>{formatCurrency(detailOrder.total, detailOrder.currency)}</span>
                </div>
              </div>
            </div>

            {(detailOrder.timeline || []).length > 0 && (
              <div>
                <h3 className="mb-2 font-display text-sm font-bold text-main">Timeline</h3>
                <ul className="space-y-2">
                  {detailOrder.timeline.map((event, index) => (
                    <li key={`${event.status}-${index}`} className="flex items-start justify-between gap-4 rounded-xl bg-[var(--surface-2)] px-3.5 py-2.5 text-xs">
                      <div>
                        <p className="font-bold capitalize text-main">{String(event.status).replace(/_/g, ' ')}</p>
                        {event.note && <p className="mt-0.5 leading-5 text-muted">{event.note}</p>}
                      </div>
                      <span className="shrink-0 whitespace-nowrap text-[11px] text-muted">{formatDateTime(event.at)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {showCancel && detailCancelable && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-500/25 dark:bg-red-500/10">
                <p className="flex items-center gap-2 text-sm font-bold text-red-700 dark:text-red-300">
                  <AlertTriangle size={16} /> Cancel this order?
                </p>
                <p className="mt-1.5 text-xs leading-5 text-red-700/90 dark:text-red-200/90">
                  Cancellation is only allowed while the order is PLACED, ACCEPTED or READY. Orders cannot be cancelled after pickup or delivery.
                  {detailOrder.paymentStatus === 'paid' && ' Because this order was paid, its payment will be marked refunded.'}
                  {detailOrder.riderId && ' The assigned rider’s capacity will be released and any open offer closed.'}
                </p>
                <label htmlFor="restaurant-cancel-reason" className="label mt-3 text-red-700 dark:text-red-200">
                  Reason <span className="font-normal normal-case">(optional)</span>
                </label>
                <textarea
                  id="restaurant-cancel-reason"
                  rows={2}
                  value={cancelReason}
                  onChange={(event) => setCancelReason(event.target.value)}
                  maxLength={300}
                  placeholder="e.g. Item out of stock"
                  className="input resize-none bg-white/80 dark:bg-transparent"
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={confirmCancel} disabled={cancelling} className="btn bg-red-600 text-white hover:bg-red-700">
                    {cancelling ? <Spinner size={14} /> : <Trash2 size={14} />} {cancelling ? 'Cancelling…' : 'Confirm cancellation'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCancel(false)
                      setCancelReason('')
                      setModalActionError('')
                    }}
                    disabled={cancelling}
                    className="btn btn-secondary"
                  >
                    Keep order
                  </button>
                </div>
              </div>
            )}

            {detailOrder.cancellationReason && (
              <p className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-xs leading-5 text-muted">
                <strong className="text-main">Cancellation reason:</strong> {detailOrder.cancellationReason}
              </p>
            )}
          </div>
        ) : null}
      </Modal>

      {deliveryOrder && <DeliveryStatusModal order={deliveryOrder} onClose={() => setDeliveryOrder(null)} />}
    </div>
  )
}
