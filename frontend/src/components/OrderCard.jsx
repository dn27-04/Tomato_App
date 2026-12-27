import { Link } from 'react-router-dom'
import { ArrowRight, Clock3, MapPin, ReceiptText, Store } from 'lucide-react'
import StatusBadge from './StatusBadge'
import { formatCurrency, formatDateTime, shortId } from '../utils/format'

export default function OrderCard({ order, to, actions, showCustomer = false, className = '' }) {
  if (!order) return null
  const items = order.items || []
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0)
  const itemSummary = items
    .slice(0, 2)
    .map((item) => `${item.quantity}× ${item.name}`)
    .join(', ')
  const restaurant = order.restaurant
  const customer = order.customer

  const body = (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="relative h-20 w-full shrink-0 overflow-hidden rounded-xl bg-[var(--surface-2)] sm:h-16 sm:w-16">
        {restaurant?.image ? (
          <img src={restaurant.image} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <span className="grid h-full w-full place-items-center text-tomato-500">
            <Store size={22} />
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] font-bold tracking-wide text-tomato-500">#{shortId(order.id)}</span>
          <StatusBadge status={order.status} size="xs" />
          <StatusBadge status={order.paymentStatus} size="xs" dot={false} />
        </div>
        <h3 className="mt-1.5 truncate font-display text-[0.98rem] font-bold text-main">
          {restaurant?.name || 'Restaurant'}
          {showCustomer && customer?.name ? <span className="font-medium text-muted"> · for {customer.name}</span> : null}
        </h3>
        <p className="mt-0.5 truncate text-xs text-muted">
          {itemSummary}
          {items.length > 2 ? ` +${items.length - 2} more` : ''}
          {itemCount ? ` · ${itemCount} item${itemCount > 1 ? 's' : ''}` : ''}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1">
            <Clock3 size={12} /> {formatDateTime(order.createdAt)}
          </span>
          <span className="inline-flex items-center gap-1">
            <ReceiptText size={12} /> {formatCurrency(order.total, order.currency)}
          </span>
          {order.rider?.name && (
            <span className="inline-flex items-center gap-1">
              <MapPin size={12} /> {order.rider.name}
            </span>
          )}
        </div>
      </div>
      {to && (
        <span className="hidden shrink-0 items-center gap-1 text-xs font-bold text-tomato-500 sm:inline-flex">
          Details <ArrowRight size={14} />
        </span>
      )}
    </div>
  )

  return (
    <div className={`card card-hover p-4 sm:p-5 ${className}`}>
      {to ? (
        <Link to={to} className="block rounded-xl focus-visible:outline-none">
          {body}
        </Link>
      ) : (
        body
      )}
      {actions && <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3.5">{actions}</div>}
    </div>
  )
}
