import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Clock3, CreditCard, RefreshCw, RotateCcw, Search, ShieldCheck, X, XCircle } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import StatusBadge from '../../components/StatusBadge'
import Pagination from '../../components/Pagination'
import { EmptyState, ErrorState, TableSkeleton } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import adminService from '../../services/adminService'
import { formatCurrency, formatDateTime, shortId } from '../../utils/format'

const LIMIT = 10
const STATUS_TABS = [
  { value: 'all', label: 'All payments' },
  { value: 'paid', label: 'Paid' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
  { value: 'refunded', label: 'Refunded' },
]

export default function Payments() {
  const toast = useToast()
  const [status, setStatus] = useState('all')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [payments, setPayments] = useState([])
  const [summary, setSummary] = useState({ paid: 0, pending: 0, failed: 0, refunded: 0, counts: {} })
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [lastUpdated, setLastUpdated] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { page, limit: LIMIT }
      if (status !== 'all') params.status = status
      if (search) params.search = search
      const data = await adminService.payments(params)
      setPayments(data.payments || [])
      setSummary(data.summary || { paid: 0, pending: 0, failed: 0, refunded: 0, counts: {} })
      const pagination = data.pagination || {}
      setTotal(pagination.total ?? 0)
      setPages(pagination.pages ?? Math.max(1, Math.ceil((pagination.total ?? 0) / LIMIT)))
      setLastUpdated(new Date())
    } catch (err) {
      setError(err.message || 'Could not load payments.')
    } finally {
      setLoading(false)
    }
  }, [page, status, search, reloadKey])

  useEffect(() => {
    void load()
  }, [load])

  const hasFilters = Boolean(status !== 'all' || search)

  const selectStatus = (value) => {
    setStatus(value)
    setPage(1)
  }

  const clearFilters = () => {
    setStatus('all')
    setSearch('')
    setSearchInput('')
    setPage(1)
  }

  const submitSearch = (event) => {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  const refresh = async () => {
    await load()
    toast.info('Payments refreshed.')
  }

  const counts = summary.counts || {}
  const filterLabel = STATUS_TABS.find((tab) => tab.value === status)?.label

  return (
    <div>
      <PageHeader
        eyebrow="Admin · Payments"
        title="Payments &amp; webhooks"
        subtitle="Every payment record created by signed mock-checkout webhooks. Summary totals cover all payments; the table follows the selected filters."
        actions={
          <button type="button" onClick={refresh} disabled={loading} className="btn btn-secondary">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Paid" value={formatCurrency(summary.paid || 0)} icon={CheckCircle2} accent="green" hint={`${counts.paid ?? 0} successful payment(s)`} />
        <StatCard title="Pending" value={formatCurrency(summary.pending || 0)} icon={Clock3} accent="amber" hint={`${counts.pending ?? 0} awaiting payment`} />
        <StatCard title="Failed" value={formatCurrency(summary.failed || 0)} icon={XCircle} accent="red" hint={`${counts.failed ?? 0} failed attempt(s)`} />
        <StatCard title="Refunded" value={formatCurrency(summary.refunded || 0)} icon={RotateCcw} accent="slate" hint={`${counts.refunded ?? 0} refund(s) after cancellation`} />
      </div>

      <div className="card mt-5 p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.value}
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
              placeholder="Search customer name, email or order ID…"
              className="input pl-9 pr-20"
              aria-label="Search payments"
            />
            <button type="submit" className="btn btn-secondary btn-sm absolute right-1.5 top-1/2 -translate-y-1/2">
              Search
            </button>
          </form>
        </div>
        {hasFilters && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-muted">
            <span>Filters:</span>
            {status !== 'all' && (
              <button type="button" onClick={() => selectStatus('all')} className="chip">
                {filterLabel} <X size={12} />
              </button>
            )}
            {search && (
              <button type="button" onClick={() => { setSearch(''); setSearchInput(''); setPage(1) }} className="chip">
                “{search}” <X size={12} />
              </button>
            )}
            <button type="button" onClick={clearFilters} className="ml-auto font-bold text-tomato-500 hover:underline">
              Clear all
            </button>
          </div>
        )}
      </div>

      <div className="mt-5">
        {error ? (
          <ErrorState title="Payments could not be loaded" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
        ) : loading && payments.length === 0 ? (
          <TableSkeleton rows={6} cols={7} />
        ) : payments.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={CreditCard}
              title={hasFilters ? 'No payments match these filters' : 'No payments yet'}
              description={
                hasFilters
                  ? 'Try another payment status or clear the search.'
                  : 'A payment record is created for each order. Paid records appear after a signature-verified webhook is processed.'
              }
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
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>
                <strong className="text-main">{total}</strong> payment{total === 1 ? '' : 's'} · {status === 'all' ? 'All payments' : filterLabel}
                {loading && <span className="ml-2 text-tomato-500">Refreshing…</span>}
              </span>
              {lastUpdated && <span>Last updated {formatDateTime(lastUpdated)}</span>}
            </div>
            <div className="table-shell">
              <div className="scroll-thin overflow-x-auto">
                <table className="table-base min-w-[1040px]">
                  <thead>
                    <tr>
                      <th>Payment</th>
                      <th>Order</th>
                      <th>Customer</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Provider</th>
                      <th>Webhook event</th>
                      <th>Paid at</th>
                      <th>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((payment) => (
                      <tr key={payment.id}>
                        <td>
                          <span className="block font-mono text-[11px] font-bold text-main">#{shortId(payment.id, 10)}</span>
                          <span className="mt-0.5 block font-mono text-[10px] text-muted">{payment.id}</span>
                        </td>
                        <td>
                          <span className="block font-mono text-[11px] font-bold text-tomato-600 dark:text-tomato-300">#{shortId(payment.orderId)}</span>
                          <span className="mt-0.5 block max-w-[150px] truncate text-[11px] text-muted">{payment.restaurantName || 'Restaurant'}</span>
                          {payment.orderStatus && (
                            <span className="mt-1 inline-block">
                              <StatusBadge status={payment.orderStatus} label={payment.orderStatus === 'ACCEPTED' ? 'Preparing' : undefined} size="xs" dot={false} />
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="block max-w-[160px] truncate text-xs font-bold text-main">{payment.customer?.name || 'Customer'}</span>
                          <span className="mt-0.5 block max-w-[160px] truncate text-[11px] text-muted">{payment.customer?.email || '—'}</span>
                        </td>
                        <td className="whitespace-nowrap">
                          <span className="font-display text-sm font-extrabold text-main">{formatCurrency(payment.amount, payment.currency)}</span>
                          {payment.orderTotal != null && Number(payment.orderTotal) !== Number(payment.amount) && (
                            <span className="mt-0.5 block text-[10px] text-muted">Order total {formatCurrency(payment.orderTotal, payment.currency)}</span>
                          )}
                        </td>
                        <td>
                          <StatusBadge status={payment.paymentStatus} size="xs" />
                          {payment.refundedAt && <span className="mt-1 block text-[10px] text-muted">Refunded {formatDateTime(payment.refundedAt)}</span>}
                        </td>
                        <td>
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--surface-2)] px-2 py-1 text-[11px] font-bold capitalize text-main">
                            <CreditCard size={11} /> {payment.provider || 'mock'}
                          </span>
                        </td>
                        <td>
                          {payment.webhookEventId ? (
                            <span className="block max-w-[150px] truncate font-mono text-[11px] text-main" title={payment.webhookEventId}>
                              {payment.webhookEventId}
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted">No verified webhook yet</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-xs text-muted">{payment.paidAt ? formatDateTime(payment.paidAt) : '—'}</td>
                        <td className="whitespace-nowrap text-xs text-muted">{formatDateTime(payment.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <Pagination page={page} pages={pages} total={total} limit={LIMIT} onPageChange={setPage} />
          </>
        )}
      </div>

      <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-line bg-[var(--surface)] px-4 py-3.5 text-[11px] leading-5 text-muted">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-emerald-500" />
        <p>
          Webhooks are accepted only with a valid <code className="rounded bg-[var(--surface-2)] px-1 font-mono">X-Signature</code> HMAC-SHA256 over{' '}
          <code className="rounded bg-[var(--surface-2)] px-1 font-mono">timestamp.rawBody</code> within the tolerance window. Event IDs are unique, so duplicate
          deliveries are acknowledged without charging or transitioning the order twice. Amount and currency must match the stored order.
        </p>
      </div>
    </div>
  )
}
