import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CreditCard, ReceiptText, RefreshCw, ShieldCheck } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import Pagination from '../../components/Pagination'
import { EmptyState, ErrorState, TableSkeleton } from '../../components/Loading'
import orderService from '../../services/orderService'
import { formatCurrency, formatDateTime, shortId } from '../../utils/format'

const LIMIT = 10

export default function PaymentHistory() {
  const [payments, setPayments] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await orderService.myPayments({ page, limit: LIMIT })
      setPayments(data.payments || [])
      const pagination = data.pagination || {}
      setTotal(pagination.total ?? data.total ?? 0)
      setPages(pagination.pages ?? Math.max(1, Math.ceil((pagination.total ?? data.total ?? 0) / LIMIT)))
    } catch (err) {
      setError(err.message || 'Could not load your payment history.')
    } finally {
      setLoading(false)
    }
  }, [page])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div>
      <PageHeader
        eyebrow="Customer · Payments"
        title="Payment history"
        subtitle="Every payment attempt for your orders, with its signed webhook event reference. Payments are recorded only after signature verification."
        actions={
          <>
            <button type="button" onClick={load} disabled={loading} className="btn btn-secondary">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link to="/customer/orders" className="btn btn-primary">
              <ReceiptText size={16} /> My orders
            </Link>
          </>
        }
      />

      <div className="mb-5 flex items-start gap-3 rounded-2xl border border-line bg-[var(--surface)] px-4 py-3.5 text-xs leading-5 text-muted">
        <ShieldCheck size={17} className="mt-0.5 shrink-0 text-emerald-500" />
        <p>
          Tomato never stores card details. This build uses a server-side mock provider: the webhook is signed with HMAC-SHA256 over the raw request body, checked
          for timestamp freshness and de-duplicated by event ID before a payment is marked <strong className="text-main">paid</strong>.
        </p>
      </div>

      {error ? (
        <ErrorState title="Payments could not be loaded" message={error} onRetry={load} />
      ) : loading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : payments.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={CreditCard}
            title="No payments yet"
            description="Once you place an order and complete the mock checkout, the payment and its webhook event will appear here."
            action={
              <Link to="/customer/orders" className="btn btn-primary">
                View my orders
              </Link>
            }
          />
        </div>
      ) : (
        <>
          {/* DESKTOP TABLE */}
          <div className="table-shell hidden md:block">
            <div className="scroll-thin overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Payment</th>
                    <th>Order</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Webhook event</th>
                    <th>Date</th>
                    <th className="text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment) => (
                    <tr key={payment.id}>
                      <td>
                        <span className="font-mono text-xs font-bold text-main">#{shortId(payment.id)}</span>
                        <span className="mt-0.5 block text-[11px] capitalize text-muted">{payment.provider || 'mock'} provider</span>
                      </td>
                      <td>
                        <span className="font-mono text-xs font-bold text-tomato-600 dark:text-tomato-300">#{shortId(payment.orderId)}</span>
                        <span className="mt-0.5 block max-w-[180px] truncate text-[11px] text-muted">{payment.restaurantName || 'Restaurant'}</span>
                      </td>
                      <td className="whitespace-nowrap font-display text-sm font-extrabold text-main">
                        {formatCurrency(payment.amount, payment.currency)}
                      </td>
                      <td>
                        <StatusBadge status={payment.paymentStatus} size="xs" />
                      </td>
                      <td>
                        {payment.webhookEventId ? (
                          <span className="block max-w-[170px] truncate font-mono text-[10px] text-muted" title={payment.webhookEventId}>
                            {payment.webhookEventId}
                          </span>
                        ) : (
                          <span className="text-[11px] text-muted">Not processed yet</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-xs text-muted">{formatDateTime(payment.paidAt || payment.createdAt)}</td>
                      <td className="text-right">
                        <Link to={`/customer/orders/${payment.orderId}/confirmation`} className="btn btn-secondary btn-sm">
                          View <ArrowRight size={13} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* MOBILE CARDS */}
          <div className="space-y-3 md:hidden">
            {payments.map((payment) => (
              <div key={payment.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] font-bold text-tomato-600 dark:text-tomato-300">Order #{shortId(payment.orderId)}</p>
                    <p className="mt-0.5 truncate text-sm font-bold text-main">{payment.restaurantName || 'Restaurant'}</p>
                  </div>
                  <StatusBadge status={payment.paymentStatus} size="xs" />
                </div>
                <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
                  <div>
                    <p className="font-display text-lg font-extrabold text-main">{formatCurrency(payment.amount, payment.currency)}</p>
                    <p className="text-[11px] text-muted">{formatDateTime(payment.paidAt || payment.createdAt)}</p>
                  </div>
                  <Link to={`/customer/orders/${payment.orderId}/confirmation`} className="btn btn-secondary btn-sm">
                    Receipt <ArrowRight size={13} />
                  </Link>
                </div>
                {payment.webhookEventId && (
                  <p className="mt-2 truncate font-mono text-[10px] text-muted" title={payment.webhookEventId}>
                    {payment.webhookEventId}
                  </p>
                )}
              </div>
            ))}
          </div>

          <Pagination page={page} pages={pages} total={total} limit={LIMIT} onPageChange={setPage} />
        </>
      )}
    </div>
  )
}
