import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  Bike,
  Clock3,
  Eye,
  ListOrdered,
  MapPin,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Store,
  Trash2,
  User,
  X,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import Pagination from '../../components/Pagination'
import Modal from '../../components/Modal'
import { EmptyState, ErrorState, Skeleton, Spinner, TableSkeleton } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import orderService from '../../services/orderService'
import adminService from '../../services/adminService'
import { formatCurrency, formatDateTime, shortId } from '../../utils/format'

const LIMIT = 10
const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'PLACED', label: 'Placed (payment pending)' },
  { value: 'ACCEPTED', label: 'Preparing' },
  { value: 'READY', label: 'Ready for pickup' },
  { value: 'PICKED_UP', label: 'Picked up' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'CANCELLED', label: 'Cancelled' },
]
const PAYMENT_OPTIONS = [
  { value: '', label: 'All payments' },
  { value: 'paid', label: 'Paid' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
  { value: 'refunded', label: 'Refunded' },
]
const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'total_desc', label: 'Highest total' },
  { value: 'total_asc', label: 'Lowest total' },
]
const CANCELABLE = ['PLACED', 'ACCEPTED', 'READY']

export default function ManageOrders() {
  const toast = useToast()
  const [searchParams] = useSearchParams()
  const [searchInput, setSearchInput] = useState(searchParams.get('search') || '')
  const [search, setSearch] = useState(searchParams.get('search') || '')
  const [status, setStatus] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(1)
  const [orders, setOrders] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const [detailId, setDetailId] = useState(null)
  const [detailOrder, setDetailOrder] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [detailReloadKey, setDetailReloadKey] = useState(0)
  const [showCancel, setShowCancel] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [modalError, setModalError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { page, limit: LIMIT, sort }
      if (status) params.status = status
      if (paymentStatus) params.paymentStatus = paymentStatus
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
  }, [page, status, paymentStatus, sort, search, reloadKey])

  useEffect(() => {
    void load()
  }, [load])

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
    setModalError('')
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

  const hasFilters = Boolean(search || status || paymentStatus || sort !== 'newest')

  const clearFilters = () => {
    setSearch('')
    setSearchInput('')
    setStatus('')
    setPaymentStatus('')
    setSort('newest')
    setPage(1)
  }

  const updateFilter = (setter) => (event) => {
    setter(event.target.value)
    setPage(1)
  }

  const submitSearch = (event) => {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  const openDetail = (id) => {
    setDetailId(id)
    setDetailOrder(null)
    setModalError('')
  }

  const closeDetail = useCallback(() => {
    if (cancelling) return
    setDetailId(null)
    setDetailOrder(null)
    setShowCancel(false)
    setModalError('')
  }, [cancelling])

  const confirmCancel = async () => {
    if (!detailOrder) return
    setCancelling(true)
    setModalError('')
    try {
      await orderService.cancel(detailOrder.id, cancelReason.trim() || 'Cancelled by administrator')
      toast.success(`Order #${shortId(detailOrder.id)} cancelled by admin.`)
      setCancelling(false)
      setDetailId(null)
      setDetailOrder(null)
      setShowCancel(false)
      setCancelReason('')
      setReloadKey((value) => value + 1)
    } catch (err) {
      setCancelling(false)
      setModalError(err.message || 'This order could not be cancelled.')
    }
  }

  const retryDispatch = async (order) => {
    if (!order || retrying) return
    setRetrying(true)
    setModalError('')
    try {
      const force = order.dispatchStatus === 'exhausted'
      await adminService.retryDispatch(order.id, force)
      toast.success(`Dispatch job queued for order #${shortId(order.id)}.`)
      setDetailReloadKey((value) => value + 1)
      setReloadKey((value) => value + 1)
    } catch (err) {
      setModalError(err.message || 'Could not queue a dispatch retry.')
    } finally {
      setRetrying(false)
    }
  }

  const canCancel = detailOrder && CANCELABLE.includes(detailOrder.status)
  const canRetry = detailOrder && detailOrder.status === 'READY' && !detailOrder.riderId

  return (
    <div>
      <PageHeader
        eyebrow="Admin · Orders"
        title="Order management"
        subtitle="Every order across all restaurants and customers. Filter by status or payment, inspect the full timeline, retry dispatch and cancel before pickup."
        actions={
          <>
            <button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={loading} className="btn btn-secondary">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link to="/admin/live-dispatch" className="btn btn-primary">
              <Radio size={16} /> Live dispatch
            </Link>
          </>
        }
      />

      <div className="card mb-5 p-4">
        <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <form onSubmit={submitSearch} className="relative">
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search order ID, customer, restaurant or address…"
              className="input pl-9 pr-20"
              aria-label="Search orders"
            />
            <button type="submit" className="btn btn-primary btn-sm absolute right-1.5 top-1/2 -translate-y-1/2">
              Search
            </button>
          </form>
          <select value={status} onChange={updateFilter(setStatus)} className="input" aria-label="Filter by order status">
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select value={paymentStatus} onChange={updateFilter(setPaymentStatus)} className="input" aria-label="Filter by payment status">
            {PAYMENT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select value={sort} onChange={updateFilter(setSort)} className="input" aria-label="Sort orders">
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        {hasFilters && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-muted">
            <span>Active filters:</span>
            {search && (
              <button type="button" onClick={() => { setSearch(''); setSearchInput(''); setPage(1) }} className="chip">
                “{search}” <X size={12} />
              </button>
            )}
            {status && (
              <button type="button" onClick={() => { setStatus(''); setPage(1) }} className="chip">
                {STATUS_OPTIONS.find((option) => option.value === status)?.label} <X size={12} />
              </button>
            )}
            {paymentStatus && (
              <button type="button" onClick={() => { setPaymentStatus(''); setPage(1) }} className="chip">
                Payment: {paymentStatus} <X size={12} />
              </button>
            )}
            <button type="button" onClick={clearFilters} className="ml-auto font-bold text-tomato-500 hover:underline">
              Clear all
            </button>
          </div>
        )}
      </div>

      {error ? (
        <ErrorState title="Orders could not be loaded" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
      ) : loading ? (
        <TableSkeleton rows={7} cols={8} />
      ) : orders.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={ListOrdered}
            title={hasFilters ? 'No orders match these filters' : 'No orders yet'}
            description={hasFilters ? 'Try a different status, payment state or search term.' : 'Customer orders will appear here as soon as they are placed.'}
            action={
              hasFilters ? (
                <button type="button" onClick={clearFilters} className="btn btn-secondary">
                  Clear filters
                </button>
              ) : null
            }
          />
        </div>
      ) : (
        <>
          <div className="mb-3 text-xs text-muted">
            <strong className="text-main">{total}</strong> order{total === 1 ? '' : 's'} found
          </div>
          <div className="table-shell">
            <div className="scroll-thin overflow-x-auto">
              <table className="table-base min-w-[1040px]">
                <thead>
                  <tr>
                    <th>Order ID</th>
                    <th>Customer</th>
                    <th>Restaurant</th>
                    <th>Items</th>
                    <th>Total</th>
                    <th>Payment</th>
                    <th>Status</th>
                    <th>Rider</th>
                    <th>Created</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => {
                    const itemCount = (order.items || []).reduce((sum, item) => sum + item.quantity, 0)
                    return (
                      <tr key={order.id}>
                        <td>
                          <span className="font-mono text-xs font-bold text-tomato-600 dark:text-tomato-300">#{shortId(order.id)}</span>
                          <span className="mt-0.5 block text-[10px] text-muted">{formatDateTime(order.createdAt)}</span>
                        </td>
                        <td>
                          <span className="block max-w-[140px] truncate text-xs font-bold text-main">{order.customer?.name || 'Customer'}</span>
                          <span className="mt-0.5 block max-w-[140px] truncate text-[11px] text-muted">{order.customer?.email || order.customer?.phone || '—'}</span>
                        </td>
                        <td>
                          <span className="block max-w-[150px] truncate text-xs font-semibold text-main">{order.restaurant?.name || 'Restaurant'}</span>
                          <span className="mt-0.5 block max-w-[150px] truncate text-[11px] text-muted">{order.restaurant?.cuisine || ''}</span>
                        </td>
                        <td>
                          <div className="max-w-[190px] space-y-0.5">
                            {(order.items || []).slice(0, 2).map((item, index) => (
                              <p key={`${item.name}-${index}`} className="truncate text-xs text-main">
                                <span className="font-bold text-tomato-500">{item.quantity}×</span> {item.name}
                              </p>
                            ))}
                            {(order.items || []).length > 2 && <p className="text-[10px] font-semibold text-muted">+{(order.items || []).length - 2} more · {itemCount} total</p>}
                          </div>
                        </td>
                        <td className="whitespace-nowrap font-display text-sm font-extrabold text-main">{formatCurrency(order.total, order.currency)}</td>
                        <td>
                          <StatusBadge status={order.paymentStatus} size="xs" dot={false} />
                        </td>
                        <td>
                          <StatusBadge status={order.status} label={order.status === 'ACCEPTED' ? 'Preparing' : undefined} size="xs" />
                        </td>
                        <td>
                          {order.riderId ? (
                            <>
                              <span className="block max-w-[110px] truncate text-xs font-semibold text-main">{order.rider?.name || 'Assigned'}</span>
                              <span className="mt-0.5 block font-mono text-[10px] text-muted">#{shortId(order.riderId, 6)}</span>
                            </>
                          ) : (
                            <span className="text-[11px] text-muted">{order.status === 'READY' ? order.dispatchStatus || 'waiting' : 'Not assigned'}</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-xs text-muted">{formatDateTime(order.createdAt)}</td>
                        <td className="text-right">
                          <button type="button" onClick={() => openDetail(order.id)} className="btn btn-secondary btn-sm">
                            <Eye size={13} /> View
                          </button>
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
        subtitle={detailOrder ? `Placed ${formatDateTime(detailOrder.createdAt, { year: true })} · ${detailOrder.restaurant?.name || 'Restaurant'}` : `Order #${shortId(detailId || '')}`}
        size="lg"
        footer={
          <>
            {canCancel && !showCancel && (
              <button type="button" onClick={() => setShowCancel(true)} className="btn btn-ghost mr-auto text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10">
                <Trash2 size={14} /> Cancel order
              </button>
            )}
            <button type="button" onClick={closeDetail} disabled={cancelling} className="btn btn-secondary">
              Close
            </button>
            {canRetry && (
              <button type="button" onClick={() => retryDispatch(detailOrder)} disabled={retrying} className="btn btn-primary">
                {retrying ? <Spinner size={15} /> : <RotateCcw size={15} />}
                {retrying ? 'Queuing…' : detailOrder.dispatchStatus === 'exhausted' ? 'Retry dispatch (reset)' : 'Retry dispatch'}
              </button>
            )}
          </>
        }
      >
        {detailLoading && !detailOrder ? (
          <div className="space-y-4">
            <Skeleton className="h-16 w-full rounded-2xl" />
            <Skeleton className="h-36 w-full rounded-2xl" />
            <Skeleton className="h-44 w-full rounded-2xl" />
          </div>
        ) : detailError ? (
          <ErrorState title="Order could not be loaded" message={detailError} onRetry={() => setDetailReloadKey((value) => value + 1)} />
        ) : detailOrder ? (
          <div className="space-y-5">
            {modalError && (
              <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <p className="leading-5">{modalError}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={detailOrder.status} label={detailOrder.status === 'ACCEPTED' ? 'Preparing' : undefined} />
              <StatusBadge status={detailOrder.paymentStatus} size="xs" dot={false} />
              <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-semibold text-muted">
                Dispatch: {detailOrder.dispatchStatus || 'idle'}
              </span>
              {detailOrder.dispatchAttempts > 0 && (
                <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-semibold text-muted">
                  Retry attempts: {detailOrder.dispatchAttempts}
                </span>
              )}
            </div>

            {detailOrder.status === 'PLACED' && detailOrder.paymentStatus !== 'paid' && (
              <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-xs leading-5 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                Payment is not confirmed yet. The restaurant cannot accept or prepare this order until the signed payment webhook succeeds.
              </p>
            )}
            {detailOrder.status === 'READY' && detailOrder.riderId && (
              <p className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-xs leading-5 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200">
                Rider <strong>{detailOrder.rider?.name || 'Tomato rider'}</strong> accepted the delivery offer and is assigned to this order.
              </p>
            )}
            {detailOrder.status === 'READY' && !detailOrder.riderId && detailOrder.dispatchStatus === 'exhausted' && (
              <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 text-xs leading-5 text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                No eligible rider was found after the configured attempts. Use <strong>Retry dispatch (reset)</strong> to clear the attempt counter and queue a fresh
                dispatch job through BullMQ.
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-[var(--surface-2)] p-4">
                <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted"><User size={12} /> Customer</p>
                <p className="mt-1.5 text-sm font-bold text-main">{detailOrder.customer?.name || 'Customer'}</p>
                {detailOrder.customer?.phone && <p className="mt-0.5 text-xs text-muted">{detailOrder.customer.phone}</p>}
                {detailOrder.customer?.email && <p className="mt-0.5 break-all text-xs text-muted">{detailOrder.customer.email}</p>}
                {detailOrder.customerId && <p className="mt-1 break-all font-mono text-[10px] text-muted">ID: {detailOrder.customerId}</p>}
              </div>
              <div className="rounded-2xl bg-[var(--surface-2)] p-4">
                <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted"><Store size={12} /> Restaurant</p>
                <p className="mt-1.5 text-sm font-bold text-main">{detailOrder.restaurant?.name || 'Restaurant'}</p>
                {detailOrder.restaurant?.address && <p className="mt-0.5 text-xs leading-5 text-muted">{detailOrder.restaurant.address}</p>}
                {detailOrder.restaurantId && <p className="mt-1 break-all font-mono text-[10px] text-muted">ID: {detailOrder.restaurantId}</p>}
              </div>
              <div className="rounded-2xl bg-[var(--surface-2)] p-4">
                <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted"><Bike size={12} /> Assigned rider</p>
                {detailOrder.rider ? (
                  <>
                    <p className="mt-1.5 text-sm font-bold text-main">{detailOrder.rider.name}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {detailOrder.rider.vehicle || 'Bike'} · {detailOrder.rider.phone || 'No phone'}
                    </p>
                    <p className="mt-1 break-all font-mono text-[10px] text-muted">Rider ID: {detailOrder.riderId}</p>
                  </>
                ) : (
                  <p className="mt-1.5 text-sm text-muted">No rider assigned to this order yet.</p>
                )}
              </div>
              <div className="rounded-2xl bg-[var(--surface-2)] p-4">
                <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted"><MapPin size={12} /> Delivery address</p>
                <p className="mt-1.5 text-sm leading-6 text-main">{detailOrder.deliveryAddress}</p>
              </div>
            </div>

            <div>
              <h3 className="mb-2 font-display text-sm font-bold text-main">Items &amp; payment</h3>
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
                        <td className="text-right">{item.quantity}</td>
                        <td className="text-right font-semibold">{formatCurrency(item.price * item.quantity)}</td>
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
                <div className="flex items-center justify-between pt-1 text-xs text-muted">
                  <span>Payment status</span>
                  <StatusBadge status={detailOrder.paymentStatus} size="xs" dot={false} />
                </div>
              </div>
            </div>

            <div className="grid gap-2 rounded-2xl bg-[var(--surface-2)] p-4 text-[11px] leading-5 text-muted sm:grid-cols-2">
              <span>Accepted: <strong className="text-main">{detailOrder.acceptedAt ? formatDateTime(detailOrder.acceptedAt) : '—'}</strong></span>
              <span>Ready: <strong className="text-main">{detailOrder.readyAt ? formatDateTime(detailOrder.readyAt) : '—'}</strong></span>
              <span>Assigned: <strong className="text-main">{detailOrder.assignedAt ? formatDateTime(detailOrder.assignedAt) : '—'}</strong></span>
              <span>Picked up: <strong className="text-main">{detailOrder.pickedUpAt ? formatDateTime(detailOrder.pickedUpAt) : '—'}</strong></span>
              <span>Delivered: <strong className="text-main">{detailOrder.deliveredAt ? formatDateTime(detailOrder.deliveredAt) : '—'}</strong></span>
              <span>Cancelled: <strong className="text-main">{detailOrder.cancelledAt ? formatDateTime(detailOrder.cancelledAt) : '—'}</strong></span>
            </div>

            {(detailOrder.timeline || []).length > 0 && (
              <div>
                <h3 className="mb-2 font-display text-sm font-bold text-main">Timeline</h3>
                <ul className="space-y-2">
                  {detailOrder.timeline.map((event, index) => (
                    <li key={`${event.status}-${index}`} className="flex items-start justify-between gap-4 rounded-xl bg-[var(--surface-2)] px-3.5 py-2.5 text-xs">
                      <div>
                        <p className="font-bold capitalize text-main">
                          {String(event.status).replace(/_/g, ' ')}
                          {event.byRole ? <span className="ml-1.5 font-normal normal-case text-muted">by {event.byRole}</span> : null}
                        </p>
                        {event.note && <p className="mt-0.5 leading-5 text-muted">{event.note}</p>}
                      </div>
                      <span className="shrink-0 whitespace-nowrap text-[11px] text-muted">{formatDateTime(event.at)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {detailOrder.cancellationReason && (
              <p className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-xs leading-5 text-muted">
                <strong className="text-main">Cancellation reason:</strong> {detailOrder.cancellationReason}
              </p>
            )}

            {showCancel && canCancel && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-500/25 dark:bg-red-500/10">
                <p className="flex items-center gap-2 text-sm font-bold text-red-700 dark:text-red-300">
                  <AlertTriangle size={16} /> Cancel this order as administrator?
                </p>
                <p className="mt-1.5 text-xs leading-5 text-red-700/90 dark:text-red-200/90">
                  Cancellation is only legal before pickup. Orders that are PICKED_UP, DELIVERED or already CANCELLED cannot be cancelled. Cancelling frees the
                  assigned rider’s capacity, closes any open offer and marks a paid payment as refunded.
                </p>
                <label htmlFor="admin-cancel-reason" className="label mt-3 text-red-700 dark:text-red-200">
                  Reason <span className="font-normal normal-case">(optional)</span>
                </label>
                <textarea
                  id="admin-cancel-reason"
                  rows={2}
                  value={cancelReason}
                  onChange={(event) => setCancelReason(event.target.value)}
                  maxLength={300}
                  placeholder="e.g. Customer requested cancellation by phone"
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
                      setModalError('')
                    }}
                    disabled={cancelling}
                    className="btn btn-secondary"
                  >
                    Keep order
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
