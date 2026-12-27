import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ClipboardList,
  CreditCard,
  Navigation,
  RefreshCw,
  Search,
  Trash2,
  Utensils,
  X,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import OrderCard from '../../components/OrderCard'
import Pagination from '../../components/Pagination'
import Modal from '../../components/Modal'
import { EmptyState, ErrorState, ListSkeleton, Spinner } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import orderService from '../../services/orderService'
import { shortId } from '../../utils/format'

const ACTIVE_STATUSES = ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP']
const CANCELABLE = ['PLACED', 'ACCEPTED']
const TABS = [
  { value: '', label: 'All' },
  { value: 'PLACED', label: 'Placed' },
  { value: 'ACCEPTED', label: 'Preparing' },
  { value: 'READY', label: 'Ready' },
  { value: 'PICKED_UP', label: 'Picked up' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'CANCELLED', label: 'Cancelled' },
]
const LIMIT = 8

export default function MyOrders() {
  const toast = useToast()
  const [status, setStatus] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [orders, setOrders] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [cancelTarget, setCancelTarget] = useState(null)
  const [cancelReason, setCancelReason] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState('')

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
      setError(err.message || 'Could not load your orders.')
    } finally {
      setLoading(false)
    }
  }, [page, status, search, reloadKey])

  useEffect(() => {
    void load()
  }, [load])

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
    setStatus('')
    setSearch('')
    setSearchInput('')
    setPage(1)
  }

  const openCancel = (order) => {
    setCancelTarget(order)
    setCancelReason('')
    setCancelError('')
  }

  const closeCancel = () => {
    if (cancelling) return
    setCancelTarget(null)
    setCancelError('')
  }

  const confirmCancel = async () => {
    if (!cancelTarget) return
    setCancelling(true)
    setCancelError('')
    try {
      await orderService.cancel(cancelTarget.id, cancelReason.trim() || 'Cancelled by customer')
      toast.success(`Order #${shortId(cancelTarget.id)} cancelled.`)
      setCancelTarget(null)
      setCancelReason('')
      setReloadKey((value) => value + 1)
    } catch (err) {
      setCancelError(err.message || 'This order could not be cancelled.')
    } finally {
      setCancelling(false)
    }
  }

  const renderActions = (order) => {
    const pendingPayment = order.status === 'PLACED' && order.paymentStatus !== 'paid'
    const actions = []
    if (pendingPayment) {
      actions.push(
        <Link key="pay" to={`/customer/orders/${order.id}/confirmation`} className="btn btn-primary btn-sm">
          <CreditCard size={14} /> Complete payment
        </Link>,
      )
    } else if (ACTIVE_STATUSES.includes(order.status)) {
      actions.push(
        <Link key="track" to={`/customer/tracking/${order.id}`} className="btn btn-primary btn-sm">
          <Navigation size={14} /> Track order
        </Link>,
      )
    } else {
      actions.push(
        <Link key="receipt" to={`/customer/orders/${order.id}/confirmation`} className="btn btn-secondary btn-sm">
          View receipt
        </Link>,
      )
      if (order.restaurant?.id) {
        actions.push(
          <Link key="again" to={`/customer/restaurants/${order.restaurant.id}`} className="btn btn-ghost btn-sm">
            <Utensils size={14} /> Order again
          </Link>,
        )
      }
    }
    if (CANCELABLE.includes(order.status)) {
      actions.push(
        <button key="cancel" type="button" onClick={() => openCancel(order)} className="btn btn-ghost btn-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10">
          <Trash2 size={14} /> Cancel order
        </button>,
      )
    }
    return actions
  }

  return (
    <div>
      <PageHeader
        eyebrow="Customer · Orders"
        title="My orders"
        subtitle="Track live deliveries, complete pending payments, cancel eligible orders and open past receipts."
        actions={
          <>
            <button type="button" onClick={() => setReloadKey((value) => value + 1)} className="btn btn-secondary" disabled={loading}>
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link to="/customer/restaurants" className="btn btn-primary">
              <Utensils size={16} /> New order
            </Link>
          </>
        }
      />

      <div className="card mb-5 p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {TABS.map((tab) => (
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
              placeholder="Search by order ID or address…"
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
            {status && (
              <button type="button" onClick={() => selectStatus('')} className="chip">
                {TABS.find((tab) => tab.value === status)?.label || status} <X size={12} />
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
            <button type="button" onClick={clearFilters} className="ml-auto font-bold text-tomato-500 hover:underline">
              Clear all
            </button>
          </div>
        )}
      </div>

      {error ? (
        <ErrorState title="Orders could not be loaded" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
      ) : loading ? (
        <ListSkeleton rows={5} />
      ) : orders.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={ClipboardList}
            title={hasFilters ? 'No orders match these filters' : 'You have not ordered yet'}
            description={
              hasFilters
                ? 'Try another status or clear the search to see all of your orders.'
                : 'Browse restaurants near you and place your first Tomato order.'
            }
            action={
              hasFilters ? (
                <button type="button" onClick={clearFilters} className="btn btn-secondary">
                  Clear filters
                </button>
              ) : (
                <Link to="/customer/restaurants" className="btn btn-primary">
                  <Utensils size={16} /> Browse restaurants
                </Link>
              )
            }
          />
        </div>
      ) : (
        <>
          <p className="mb-3 text-xs text-muted">
            {total} order{total === 1 ? '' : 's'} found
          </p>
          <div className="space-y-3">
            {orders.map((order) => {
              const pendingPayment = order.status === 'PLACED' && order.paymentStatus !== 'paid'
              const destination = pendingPayment
                ? `/customer/orders/${order.id}/confirmation`
                : ACTIVE_STATUSES.includes(order.status)
                  ? `/customer/tracking/${order.id}`
                  : `/customer/orders/${order.id}/confirmation`
              return <OrderCard key={order.id} order={order} to={destination} actions={renderActions(order)} />
            })}
          </div>
          <Pagination page={page} pages={pages} total={total} limit={LIMIT} onPageChange={setPage} />
        </>
      )}

      <Modal
        open={Boolean(cancelTarget)}
        onClose={closeCancel}
        title={cancelTarget ? `Cancel order #${shortId(cancelTarget.id)}?` : 'Cancel order'}
        subtitle={cancelTarget?.restaurant?.name}
        size="sm"
        footer={
          <>
            <button type="button" onClick={closeCancel} disabled={cancelling} className="btn btn-secondary">
              Keep order
            </button>
            <button type="button" onClick={confirmCancel} disabled={cancelling} className="btn bg-red-600 text-white hover:bg-red-700">
              {cancelling ? <Spinner size={15} /> : <Trash2 size={15} />} {cancelling ? 'Cancelling…' : 'Cancel order'}
            </button>
          </>
        }
      >
        {cancelTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle size={17} className="mt-0.5 shrink-0" />
              <div className="space-y-1 text-xs leading-5">
                <p>
                  Orders can only be cancelled while they are <strong>PLACED</strong> or <strong>ACCEPTED (preparing)</strong>. Once a rider picks the order up,
                  cancellation is rejected.
                </p>
                {cancelTarget.paymentStatus === 'paid' && <p>A paid order will be marked refunded when cancelled.</p>}
              </div>
            </div>
            <div>
              <label htmlFor="cancel-reason" className="label">
                Reason <span className="font-normal normal-case text-muted">(optional)</span>
              </label>
              <textarea
                id="cancel-reason"
                rows={3}
                value={cancelReason}
                onChange={(event) => setCancelReason(event.target.value)}
                maxLength={300}
                placeholder="e.g. Ordered from the wrong restaurant"
                className="input resize-none"
              />
              <p className="mt-1 text-[11px] text-muted">{cancelReason.length}/300</p>
            </div>
            {cancelError && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                {cancelError}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
