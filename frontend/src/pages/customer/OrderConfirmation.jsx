import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bike,
  CheckCircle2,
  ClipboardCopy,
  Clock3,
  CreditCard,
  Loader2,
  MapPin,
  Navigation,
  ReceiptText,
  ShieldCheck,
  Store,
  Timer,
  Utensils,
  XCircle,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import { ErrorState, Skeleton } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import orderService from '../../services/orderService'
import { formatCurrency, formatDateTime, shortId } from '../../utils/format'

const REFUNDED_STATUSES = ['CANCELLED']

export default function OrderConfirmation() {
  const { id } = useParams()
  const toast = useToast()
  const [order, setOrder] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [paying, setPaying] = useState(false)
  const [payError, setPayError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await orderService.get(id)
      setOrder(data.order)
    } catch (err) {
      setError(err.message || 'Could not load this order.')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  const payNow = async () => {
    setPaying(true)
    setPayError('')
    try {
      await orderService.mockCheckout(order.id)
      const fresh = await orderService.get(order.id)
      setOrder(fresh.order)
      toast.success('Payment verified by signed webhook. Your order is now with the restaurant.')
    } catch (err) {
      setPayError(err.message || 'Payment could not be completed. Please try again.')
      toast.error(err.message || 'Payment could not be completed.')
    } finally {
      setPaying(false)
    }
  }

  const copyOrderId = async () => {
    try {
      await navigator.clipboard.writeText(order.id)
      toast.success('Order ID copied.')
    } catch {
      toast.info(`Order ID: ${order.id}`)
    }
  }

  if (loading) {
    return (
      <div>
        <PageHeader eyebrow="Customer · Order" title="Order confirmation" subtitle="Loading your order details…" />
        <div className="card space-y-4 p-6">
          <Skeleton className="h-12 w-12 rounded-2xl" />
          <Skeleton className="h-7 w-64" />
          <Skeleton className="h-4 w-96 max-w-full" />
          <Skeleton className="h-11 w-44 rounded-xl" />
        </div>
        <div className="mt-6 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    )
  }

  if (error || !order) {
    return (
      <div>
        <Link to="/customer/orders" className="btn btn-ghost btn-sm mb-3">
          <ArrowLeft size={15} /> Back to my orders
        </Link>
        <ErrorState title="Order unavailable" message={error || 'This order could not be found.'} onRetry={load} />
      </div>
    )
  }

  const paid = order.paymentStatus === 'paid'
  const pending = order.paymentStatus === 'pending' || order.paymentStatus === 'failed'
  const cancelled = REFUNDED_STATUSES.includes(order.status)
  const active = ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP'].includes(order.status)

  const hero = cancelled
    ? {
        wrapper: 'border-red-200 bg-red-50 dark:border-red-500/25 dark:bg-red-500/10',
        iconWrap: 'bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-300',
        Icon: XCircle,
        title: 'This order was cancelled',
        text:
          order.paymentStatus === 'refunded'
            ? 'The order was cancelled. Because it had been paid, the payment is marked as refunded in Tomato.'
            : 'The order was cancelled before payment was confirmed. You can place a new order any time.',
      }
    : paid
      ? {
          wrapper: 'border-emerald-200 bg-emerald-50 dark:border-emerald-500/25 dark:bg-emerald-500/10',
          iconWrap: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
          Icon: CheckCircle2,
          title: 'Payment confirmed. Your order is with the kitchen.',
          text:
            order.status === 'ACCEPTED'
              ? 'The signed payment webhook was verified and the restaurant has accepted your order. A nearby rider will be requested as soon as it is READY.'
              : `Payment was verified. Current order status: ${order.status.replace('_', ' ')}.`,
        }
      : {
          wrapper: 'border-amber-200 bg-amber-50 dark:border-amber-500/25 dark:bg-amber-500/10',
          iconWrap: 'bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
          Icon: Timer,
          title: 'Order placed — complete payment to confirm it',
          text:
            order.paymentStatus === 'failed'
              ? 'The last payment attempt failed. You can try the mock provider again. The kitchen will only accept the order after payment succeeds.'
              : 'Your order is saved as PLACED with payment pending. The kitchen will not prepare it until the signed provider webhook confirms payment.',
        }

  return (
    <div>
      <Link to="/customer/orders" className="btn btn-ghost btn-sm mb-3">
        <ArrowLeft size={15} /> Back to my orders
      </Link>
      <PageHeader
        eyebrow="Customer · Order"
        title="Order confirmation"
        subtitle="Payment status, receipt and the next step for this order."
        actions={
          <>
            {active && (
              <Link to={`/customer/tracking/${order.id}`} className="btn btn-secondary">
                <Navigation size={15} /> Track live
              </Link>
            )}
            <Link to="/customer/restaurants" className="btn btn-ghost">
              <Utensils size={15} /> Order again
            </Link>
          </>
        }
      />

      {/* STATUS HERO */}
      <section className={`rounded-3xl border p-6 sm:p-7 ${hero.wrapper}`}>
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl ${hero.iconWrap}`}>
              <hero.Icon size={27} />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={order.status} label={order.status === 'ACCEPTED' ? 'Preparing' : undefined} size="xs" />
                <StatusBadge status={order.paymentStatus} size="xs" dot={false} />
              </div>
              <h2 className="mt-2.5 font-display text-xl font-extrabold leading-snug tracking-tight text-main sm:text-2xl">{hero.title}</h2>
              <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted">{hero.text}</p>
            </div>
          </div>
          {pending && !cancelled && (
            <div className="shrink-0">
              <button type="button" onClick={payNow} disabled={paying} className="btn btn-primary btn-lg w-full sm:w-auto">
                {paying ? (
                  <>
                    <Loader2 size={18} className="animate-spin" /> Verifying payment…
                  </>
                ) : (
                  <>
                    <CreditCard size={18} /> Pay {formatCurrency(order.total)} now
                  </>
                )}
              </button>
              <p className="mt-2 text-center text-[11px] text-muted sm:text-left">Mock provider · signed webhook · idempotent</p>
            </div>
          )}
        </div>
        {payError && (
          <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-white/70 px-4 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-200">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <p>{payError}</p>
          </div>
        )}
        {pending && !cancelled && (
          <p className="mt-4 inline-flex items-start gap-2 text-[11px] leading-5 text-muted">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-500" />
            The browser only sends the order ID. Tomato builds the provider event with the trusted stored amount, signs it server-side with HMAC-SHA256 and
            processes it through the same webhook verification used for external providers.
          </p>
        )}
      </section>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.45fr_1fr]">
        {/* ITEMS + BILL */}
        <div className="min-w-0 space-y-5">
          <section className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-tomato-50 text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300">
                  <ReceiptText size={19} />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-main">Order #{shortId(order.id)}</h2>
                  <p className="text-xs text-muted">Placed {formatDateTime(order.createdAt, { year: true })}</p>
                </div>
              </div>
              <button type="button" onClick={copyOrderId} className="btn btn-secondary btn-sm">
                <ClipboardCopy size={14} /> Copy full order ID
              </button>
            </div>

            <div className="mt-5 flex items-center gap-3 rounded-2xl bg-[var(--surface-2)] px-4 py-3.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--surface)] text-tomato-500 shadow-sm">
                <Store size={17} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-main">{order.restaurant?.name || 'Restaurant'}</p>
                <p className="truncate text-[11px] text-muted">{order.restaurant?.address || 'Pickup kitchen'}</p>
              </div>
              {order.rider?.name && (
                <span className="ml-auto hidden items-center gap-1.5 text-xs font-semibold text-muted sm:inline-flex">
                  <Bike size={14} className="text-tomato-500" /> {order.rider.name}
                </span>
              )}
            </div>

            <div className="mt-4 divide-y divide-[var(--line)]">
              {(order.items || []).map((item, index) => (
                <div key={`${item.menuItemId || item.name}-${index}`} className="flex items-center justify-between gap-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-[var(--surface-2)]">
                      {item.image ? (
                        <img src={item.image} alt="" className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <span className="grid h-full w-full place-items-center text-tomato-500">
                          <Utensils size={17} />
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-main">{item.name}</p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {item.quantity} × {formatCurrency(item.price)}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-bold text-main">{formatCurrency(item.price * item.quantity)}</span>
                </div>
              ))}
            </div>

            <div className="mt-3 space-y-2.5 border-t border-line pt-4 text-sm">
              <div className="flex justify-between text-muted">
                <span>Subtotal</span>
                <span className="font-semibold text-main">{formatCurrency(order.subtotal ?? order.total)}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Delivery fee</span>
                <span className="font-semibold text-main">{Number(order.deliveryFee || 0) === 0 ? 'Free' : formatCurrency(order.deliveryFee)}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Taxes</span>
                <span className="font-semibold text-main">{formatCurrency(order.tax || 0)}</span>
              </div>
              <div className="flex items-center justify-between border-t border-line pt-3 font-display text-xl font-extrabold text-main">
                <span>Total</span>
                <span>{formatCurrency(order.total, order.currency)}</span>
              </div>
            </div>
          </section>

          {order.statusHistory && order.statusHistory.length > 0 && (
            <section className="card p-5 sm:p-6">
              <h2 className="font-display text-lg font-bold text-main">Order timeline</h2>
              <p className="mt-1 text-xs text-muted">Every status change recorded by the backend.</p>
            </section>
          )}
        </div>

        {/* PAYMENT + DELIVERY */}
        <div className="space-y-5">
          <section className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-main">Payment</h2>
              <StatusBadge status={order.paymentStatus} size="xs" />
            </div>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Amount</dt>
                <dd className="font-display text-base font-extrabold text-main">{formatCurrency(order.total, order.currency)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Method</dt>
                <dd className="font-semibold text-main">Mock provider</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Order status</dt>
                <dd>
                  <StatusBadge status={order.status} label={order.status === 'ACCEPTED' ? 'Preparing' : undefined} size="xs" />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Payment verified</dt>
                <dd className="font-semibold text-main">{paid ? 'Yes, by signed webhook' : 'Not yet'}</dd>
              </div>
            </dl>
            <div className="mt-4 flex items-start gap-2 rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-[11px] leading-5 text-muted">
              <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-500" />
              <p>
                {paid
                  ? 'A valid payment.succeeded event was verified over the raw body with HMAC-SHA256, matched to the stored order amount and recorded once.'
                  : 'Tomato will only accept this order after a valid signed payment event matches the stored order total.'}
              </p>
            </div>
            <Link to="/customer/payments" className="btn btn-ghost btn-sm mt-3 w-full">
              View payment history <ArrowRight size={14} />
            </Link>
          </section>

          <section className="card p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold text-main">Delivery details</h2>
            <dl className="mt-4 space-y-3.5 text-sm">
              <div className="flex items-start gap-3">
                <MapPin size={16} className="mt-0.5 shrink-0 text-tomato-500" />
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Deliver to</dt>
                  <dd className="mt-1 leading-6 text-main">{order.deliveryAddress}</dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Clock3 size={16} className="mt-0.5 shrink-0 text-tomato-500" />
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Original delivery estimate</dt>
                  <dd className="mt-1 text-main">
                    {order.estimatedDeliveryTime ? formatDateTime(order.estimatedDeliveryTime) : 'Not available'}
                    <span className="block text-[11px] text-muted">Estimate only — live ETA is shown on the tracking page.</span>
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Bike size={16} className="mt-0.5 shrink-0 text-tomato-500" />
                <div>
                  <dt className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Rider</dt>
                  <dd className="mt-1 text-main">
                    {order.rider?.name ? (
                      <>
                        {order.rider.name}
                        {order.rider.phone ? <span className="block text-xs text-muted">{order.rider.phone}</span> : null}
                      </>
                    ) : (
                      <span className="text-muted">No rider assigned yet</span>
                    )}
                  </dd>
                </div>
              </div>
            </dl>
            {active && (
              <Link to={`/customer/tracking/${order.id}`} className="btn btn-primary mt-5 w-full">
                <Navigation size={15} /> Track this order live
              </Link>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
