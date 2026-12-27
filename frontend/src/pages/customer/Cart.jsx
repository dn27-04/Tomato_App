import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Bike, Clock3, Minus, Plus, ShieldCheck, ShoppingBag, Store, Trash2, Utensils } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import { EmptyState } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import { useCart } from '../../context/CartContext'
import { formatCurrency } from '../../utils/format'

export default function Cart() {
  const {
    restaurant,
    items,
    itemCount,
    subtotal,
    deliveryFee,
    tax,
    total,
    updateQuantity,
    removeItem,
    clearCart,
  } = useCart()
  const toast = useToast()

  if (!items.length || !restaurant) {
    return (
      <div>
        <PageHeader
          eyebrow="Customer · Cart"
          title="Your cart"
          subtitle="Review your dishes before checkout. You can order from one restaurant at a time."
        />
        <div className="card">
          <EmptyState
            icon={ShoppingBag}
            title="Your cart is empty"
            description="Browse restaurants near you, pick a kitchen and add something delicious."
            action={
              <Link to="/customer/restaurants" className="btn btn-primary">
                <Utensils size={16} /> Browse restaurants
              </Link>
            }
          />
        </div>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        eyebrow="Customer · Cart"
        title="Your cart"
        subtitle="Review your dishes, adjust quantities and continue to checkout."
        actions={
          <button
            type="button"
            onClick={() => {
              clearCart()
              toast.info('Cart cleared.')
            }}
            className="btn btn-secondary"
          >
            <Trash2 size={15} /> Clear cart
          </button>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[1.55fr_1fr]">
        <div className="min-w-0 space-y-4">
          <div className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-2)]">
                {restaurant.image ? (
                  <img src={restaurant.image} alt={restaurant.name} className="h-full w-full object-cover" />
                ) : (
                  <span className="grid h-full w-full place-items-center text-tomato-500">
                    <Store size={22} />
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-tomato-500">Ordering from</p>
                <h2 className="truncate font-display text-lg font-bold text-main">{restaurant.name}</h2>
                <p className="mt-0.5 truncate text-xs text-muted">{restaurant.address}</p>
              </div>
            </div>
            <Link to={`/customer/restaurants/${restaurant.id}`} className="btn btn-secondary btn-sm shrink-0">
              <Plus size={14} /> Add more items
            </Link>
          </div>

          <div className="card divide-y divide-[var(--line)] p-0">
            {items.map((item) => (
              <div key={item.menuItemId} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-2)]">
                  {item.image ? (
                    <img src={item.image} alt={item.name} className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <span className="grid h-full w-full place-items-center text-tomato-500">
                      <Utensils size={22} />
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-[0.98rem] font-bold text-main">{item.name}</h3>
                  <p className="mt-1 text-xs text-muted">{formatCurrency(item.price)} each</p>
                  <p className="mt-2 font-display text-base font-extrabold text-main sm:hidden">
                    {formatCurrency(item.price * item.quantity)}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <div className="flex items-center gap-1 rounded-xl border border-line bg-[var(--surface-2)] p-1">
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.menuItemId, item.quantity - 1)}
                      className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface)] text-main shadow-sm transition hover:text-tomato-500"
                      aria-label={`Decrease quantity of ${item.name}`}
                    >
                      {item.quantity === 1 ? <Trash2 size={14} /> : <Minus size={15} />}
                    </button>
                    <span className="w-7 text-center font-display text-sm font-extrabold text-main">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.menuItemId, Math.min(50, item.quantity + 1))}
                      disabled={item.quantity >= 50}
                      className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface)] text-main shadow-sm transition hover:text-tomato-500 disabled:opacity-40"
                      aria-label={`Increase quantity of ${item.name}`}
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                  <span className="hidden w-24 text-right font-display text-base font-extrabold text-main sm:block">
                    {formatCurrency(item.price * item.quantity)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      removeItem(item.menuItemId)
                      toast.info(`${item.name} removed from cart.`)
                    }}
                    className="btn btn-ghost btn-icon text-muted hover:text-red-500"
                    aria-label={`Remove ${item.name} from cart`}
                    title="Remove item"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-line bg-[var(--surface-2)] px-4 py-3.5 text-xs leading-5 text-muted">
            <strong className="font-bold text-main">One restaurant per order.</strong> Adding a dish from another kitchen replaces this cart. Final prices,
            taxes and delivery fees are recalculated on the server from live menu prices.
          </div>
        </div>

        <aside className="lg:sticky lg:top-24">
          <div className="card p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold text-main">Order summary</h2>
            <div className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between gap-3 text-muted">
                <span>
                  Subtotal ({itemCount} item{itemCount > 1 ? 's' : ''})
                </span>
                <span className="font-semibold text-main">{formatCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between gap-3 text-muted">
                <span>Delivery fee</span>
                <span className="font-semibold text-main">{deliveryFee === 0 ? 'Free' : formatCurrency(deliveryFee)}</span>
              </div>
              <div className="flex justify-between gap-3 text-muted">
                <span>Taxes (5%)</span>
                <span className="font-semibold text-main">{formatCurrency(tax)}</span>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-line pt-3.5 font-display text-xl font-extrabold text-main">
                <span>Total</span>
                <span>{formatCurrency(total)}</span>
              </div>
            </div>

            <div className="mt-5 grid gap-2 rounded-2xl bg-[var(--surface-2)] p-4 text-xs text-muted">
              <p className="inline-flex items-center gap-2">
                <Clock3 size={14} className="text-tomato-500" /> Prep time about {restaurant.prepTimeMinutes || 15} minutes
              </p>
              <p className="inline-flex items-center gap-2">
                <Bike size={14} className="text-tomato-500" /> Nearest available rider is requested when the kitchen marks it READY
              </p>
              <p className="inline-flex items-center gap-2">
                <ShieldCheck size={14} className="text-emerald-500" /> Payment is confirmed by a signed webhook, not by the browser
              </p>
            </div>

            <Link to="/customer/checkout" className="btn btn-primary btn-lg mt-5 w-full">
              Proceed to checkout <ArrowRight size={17} />
            </Link>
            <Link to={`/customer/restaurants/${restaurant.id}`} className="btn btn-ghost mt-2 w-full">
              <ArrowLeft size={15} /> Keep browsing the menu
            </Link>
          </div>
        </aside>
      </div>
    </div>
  )
}
