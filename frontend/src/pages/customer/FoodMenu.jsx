import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Bike,
  Clock3,
  MapPin,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Star,
  Store,
  Trash2,
  Utensils,
  X,
} from 'lucide-react'
import StatusBadge from '../../components/StatusBadge'
import { EmptyState, ErrorState, Skeleton, Spinner } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import { useCart } from '../../context/CartContext'
import orderService from '../../services/orderService'
import { formatCurrency } from '../../utils/format'

export default function FoodMenu() {
  const { id } = useParams()
  const cart = useCart()
  const toast = useToast()
  const [restaurant, setRestaurant] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [category, setCategory] = useState('All')
  const [search, setSearch] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await orderService.restaurant(id)
      setRestaurant(data.restaurant)
    } catch (err) {
      setError(err.message || 'Could not load this restaurant.')
      setRestaurant(null)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    setCategory('All')
    setSearch('')
    void load()
  }, [load])

  const menu = restaurant?.menu || []
  const categories = useMemo(() => {
    const counts = new Map()
    for (const item of menu) {
      const key = item.category || 'Popular'
      counts.set(key, (counts.get(key) || 0) + 1)
    }
    return [{ name: 'All', count: menu.length }, ...Array.from(counts.entries()).map(([name, count]) => ({ name, count }))]
  }, [menu])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return menu.filter((item) => {
      const inCategory = category === 'All' || (item.category || 'Popular') === category
      const inSearch = !query || item.name.toLowerCase().includes(query) || (item.description || '').toLowerCase().includes(query)
      return inCategory && inSearch
    })
  }, [menu, category, search])

  const sameRestaurant = Boolean(restaurant && cart.restaurant?.id === restaurant.id)
  const otherCart = Boolean(cart.restaurant && cart.items.length > 0 && !sameRestaurant)
  const cartQtyFor = (itemId) => (sameRestaurant ? cart.quantityOf(itemId) : 0)

  const addToCart = (item) => {
    if (!restaurant?.isAvailable) {
      toast.info('This restaurant is currently closed.')
      return
    }
    if (item.isAvailable === false) {
      toast.info(`${item.name} is currently unavailable.`)
      return
    }
    if (otherCart) {
      cart.addItem(
        restaurant,
        { id: item.id, name: item.name, price: item.price, image: item.image || restaurant.image || '' },
        1,
      )
      toast.success(`Cart switched to ${restaurant.name}. ${item.name} added.`)
      return
    }
    cart.addItem(
      restaurant,
      { id: item.id, name: item.name, price: item.price, image: item.image || restaurant.image || '' },
      1,
    )
    toast.success(`${item.name} added to cart.`)
  }

  if (loading) {
    return (
      <div>
        <Skeleton className="h-5 w-36" />
        <div className="card mt-4 overflow-hidden">
          <Skeleton className="h-52 w-full rounded-none sm:h-64" />
          <div className="space-y-3 p-6">
            <Skeleton className="h-7 w-64" />
            <Skeleton className="h-4 w-80 max-w-full" />
            <Skeleton className="h-4 w-48" />
          </div>
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-[1.7fr_1fr]">
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="card flex gap-4 p-4">
                <Skeleton className="h-24 w-24 shrink-0 rounded-xl" />
                <div className="flex-1 space-y-2.5">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-3/4" />
                  <Skeleton className="h-8 w-24 rounded-lg" />
                </div>
              </div>
            ))}
          </div>
          <div className="card h-64 p-5">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="mt-4 h-3 w-full" />
            <Skeleton className="mt-2 h-3 w-2/3" />
          </div>
        </div>
      </div>
    )
  }

  if (error || !restaurant) {
    return (
      <div>
        <Link to="/customer/restaurants" className="btn btn-ghost btn-sm mb-4">
          <ArrowLeft size={15} /> Back to restaurants
        </Link>
        <ErrorState title="Restaurant unavailable" message={error || 'This restaurant could not be found.'} onRetry={load} />
      </div>
    )
  }

  return (
    <div className="pb-24 lg:pb-0">
      <Link to="/customer/restaurants" className="btn btn-ghost btn-sm mb-4">
        <ArrowLeft size={15} /> Back to restaurants
      </Link>

      {/* RESTAURANT HERO */}
      <div className="card relative overflow-hidden">
        <div className="relative h-48 bg-[var(--surface-2)] sm:h-64">
          {restaurant.image ? (
            <img src={restaurant.image} alt={restaurant.name} className="h-full w-full object-cover" />
          ) : (
            <div className="grid h-full w-full place-items-center bg-gradient-to-br from-tomato-500/20 via-amber-400/10 to-navy-900/10 text-tomato-500">
              <Store size={54} strokeWidth={1.3} />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-navy-950/85 via-navy-950/25 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-5 text-white sm:p-7">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={restaurant.isAvailable ? 'Open' : 'Closed'} size="xs" />
              <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold backdrop-blur">{restaurant.cuisine}</span>
            </div>
            <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{restaurant.name}</h1>
            <p className="mt-1.5 inline-flex items-start gap-1.5 text-xs leading-5 text-white/85 sm:text-sm">
              <MapPin size={14} className="mt-0.5 shrink-0" /> {restaurant.address}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 sm:p-5">
          <div className="rounded-xl bg-[var(--surface-2)] px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Rating</p>
            <p className="mt-1 inline-flex items-center gap-1.5 font-display text-base font-bold text-main">
              <Star size={15} className="fill-amber-400 text-amber-400" />
              {Number(restaurant.rating || 0) > 0 ? Number(restaurant.rating).toFixed(1) : 'New'}
              {restaurant.ratingCount > 0 && <span className="text-[11px] font-medium text-muted">({restaurant.ratingCount})</span>}
            </p>
          </div>
          <div className="rounded-xl bg-[var(--surface-2)] px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Prep time</p>
            <p className="mt-1 inline-flex items-center gap-1.5 font-display text-base font-bold text-main">
              <Clock3 size={15} className="text-tomato-500" /> {restaurant.prepTimeMinutes || 15} min
            </p>
          </div>
          <div className="rounded-xl bg-[var(--surface-2)] px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Delivery fee</p>
            <p className="mt-1 inline-flex items-center gap-1.5 font-display text-base font-bold text-main">
              <Bike size={15} className="text-tomato-500" /> {Number(restaurant.deliveryFee || 0) === 0 ? 'Free' : formatCurrency(restaurant.deliveryFee)}
            </p>
          </div>
          <div className="rounded-xl bg-[var(--surface-2)] px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Menu</p>
            <p className="mt-1 inline-flex items-center gap-1.5 font-display text-base font-bold text-main">
              <Utensils size={15} className="text-tomato-500" /> {menu.length} items
            </p>
          </div>
        </div>
      </div>

      {!restaurant.isAvailable && (
        <div className="mt-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
          <Clock3 size={17} className="mt-0.5 shrink-0" />
          <p>
            <strong>{restaurant.name} is currently closed.</strong> You can browse the menu, but ordering is disabled until the kitchen reopens.
          </p>
        </div>
      )}

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.7fr_1fr]">
        <div className="min-w-0">
          {/* CATEGORY CHIPS + SEARCH */}
          <div className="mb-4 flex flex-col gap-3">
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search this menu…"
                className="input pl-10 pr-10"
                aria-label="Search menu"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted hover:text-main"
                  aria-label="Clear menu search"
                >
                  <X size={15} />
                </button>
              )}
            </div>
            <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {categories.map((entry) => (
                <button
                  key={entry.name}
                  type="button"
                  onClick={() => setCategory(entry.name)}
                  className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                    category === entry.name
                      ? 'border-tomato-500 bg-tomato-500 text-white shadow-glow'
                      : 'border-line bg-[var(--surface)] text-muted hover:border-tomato-300 hover:text-main'
                  }`}
                >
                  {entry.name} <span className={category === entry.name ? 'text-white/75' : 'text-muted'}>({entry.count})</span>
                </button>
              ))}
            </div>
          </div>

          {menu.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={Utensils}
                title="This kitchen is still writing its menu"
                description="No dishes have been added yet. Please check back soon or explore another restaurant."
                action={
                  <Link to="/customer/restaurants" className="btn btn-secondary">
                    Explore other kitchens
                  </Link>
                }
              />
            </div>
          ) : filtered.length === 0 ? (
            <div className="card">
              <EmptyState
                icon={Search}
                title="No dishes match your search"
                description="Try a different dish name or choose another category."
                action={
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('')
                      setCategory('All')
                    }}
                    className="btn btn-secondary"
                  >
                    Reset menu filters
                  </button>
                }
              />
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((item) => {
                const qty = cartQtyFor(item.id)
                const unavailable = item.isAvailable === false
                return (
                  <article key={item.id} className={`card flex gap-4 p-4 transition ${unavailable ? 'opacity-70' : 'card-hover'}`}>
                    <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-2)] sm:h-28 sm:w-28">
                      {item.image ? (
                        <img src={item.image} alt={item.name} loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <span className="grid h-full w-full place-items-center text-tomato-500">
                          <Utensils size={26} />
                        </span>
                      )}
                      {unavailable && (
                        <span className="absolute inset-x-0 bottom-0 bg-navy-950/75 py-1 text-center text-[10px] font-bold text-white">
                          Unavailable
                        </span>
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                        <div className="min-w-0">
                          <h3 className="font-display text-[0.98rem] font-bold text-main">{item.name}</h3>
                          <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-tomato-500">{item.category || 'Popular'}</p>
                        </div>
                        <span className="font-display text-base font-extrabold text-main">{formatCurrency(item.price)}</span>
                      </div>
                      {item.description && <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-muted">{item.description}</p>}
                      <div className="mt-auto flex items-center justify-end pt-3">
                        {unavailable || !restaurant.isAvailable ? (
                          <span className="rounded-lg border border-line bg-[var(--surface-2)] px-3 py-1.5 text-[11px] font-bold text-muted">
                            {!restaurant.isAvailable ? 'Kitchen closed' : 'Not available'}
                          </span>
                        ) : qty > 0 ? (
                          <div className="flex items-center gap-1 rounded-xl border border-tomato-200 bg-tomato-50 p-1 dark:border-tomato-500/25 dark:bg-tomato-500/10">
                            <button
                              type="button"
                              onClick={() => cart.updateQuantity(item.id, qty - 1)}
                              className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface)] text-tomato-600 shadow-sm transition hover:bg-tomato-500 hover:text-white"
                              aria-label={`Remove one ${item.name}`}
                            >
                              {qty === 1 ? <Trash2 size={14} /> : <Minus size={15} />}
                            </button>
                            <span className="w-7 text-center font-display text-sm font-extrabold text-main">{qty}</span>
                            <button
                              type="button"
                              onClick={() => cart.addItem(restaurant, item, 1)}
                              disabled={qty >= 50}
                              className="grid h-8 w-8 place-items-center rounded-lg bg-tomato-500 text-white shadow-sm transition hover:bg-tomato-600 disabled:opacity-50"
                              aria-label={`Add one more ${item.name}`}
                            >
                              <Plus size={15} />
                            </button>
                          </div>
                        ) : (
                          <button type="button" onClick={() => addToCart(item)} className="btn btn-primary btn-sm">
                            <Plus size={14} /> Add to cart
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>

        {/* CART PANEL */}
        <aside className="lg:sticky lg:top-24">
          <div className="card p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="inline-flex items-center gap-2 font-display text-base font-bold text-main">
                <ShoppingBag size={17} className="text-tomato-500" /> Your cart
              </h2>
              {sameRestaurant && cart.itemCount > 0 && (
                <span className="rounded-full bg-tomato-50 px-2.5 py-1 text-[11px] font-bold text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300">
                  {cart.itemCount} item{cart.itemCount > 1 ? 's' : ''}
                </span>
              )}
            </div>

            {sameRestaurant && cart.items.length > 0 ? (
              <>
                <p className="mt-1 text-xs text-muted">From {restaurant.name}</p>
                <div className="scroll-thin mt-4 max-h-64 space-y-3 overflow-y-auto pr-1">
                  {cart.items.map((item) => (
                    <div key={item.menuItemId} className="flex items-start gap-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-main">{item.name}</p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {item.quantity} × {formatCurrency(item.price)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => cart.updateQuantity(item.menuItemId, item.quantity - 1)}
                          className="grid h-6 w-6 place-items-center rounded-md border border-line text-muted hover:text-main"
                          aria-label={`Decrease ${item.name}`}
                        >
                          <Minus size={12} />
                        </button>
                        <span className="w-6 text-center text-xs font-bold text-main">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => cart.updateQuantity(item.menuItemId, Math.min(50, item.quantity + 1))}
                          className="grid h-6 w-6 place-items-center rounded-md border border-line text-muted hover:text-main"
                          aria-label={`Increase ${item.name}`}
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                      <span className="w-16 shrink-0 text-right text-sm font-bold text-main">{formatCurrency(item.price * item.quantity)}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
                  <div className="flex justify-between text-muted">
                    <span>Subtotal</span>
                    <span className="font-semibold text-main">{formatCurrency(cart.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-muted">
                    <span>Delivery fee</span>
                    <span className="font-semibold text-main">{cart.deliveryFee === 0 ? 'Free' : formatCurrency(cart.deliveryFee)}</span>
                  </div>
                  <div className="flex justify-between text-muted">
                    <span>Taxes (5%)</span>
                    <span className="font-semibold text-main">{formatCurrency(cart.tax)}</span>
                  </div>
                  <div className="flex justify-between border-t border-line pt-2.5 font-display text-base font-extrabold text-main">
                    <span>Total</span>
                    <span>{formatCurrency(cart.total)}</span>
                  </div>
                </div>
                <Link to="/customer/cart" className="btn btn-primary mt-4 w-full">
                  Go to cart <ArrowRight size={15} />
                </Link>
              </>
            ) : otherCart ? (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                <p className="font-bold">Your cart has items from {cart.restaurant.name}.</p>
                <p className="mt-1.5 text-xs leading-5">
                  You can only order from one restaurant at a time. Adding a dish here will start a fresh cart for {restaurant.name}.
                </p>
                <Link to="/customer/cart" className="btn btn-secondary btn-sm mt-3 bg-white/70 dark:bg-transparent">
                  View current cart
                </Link>
              </div>
            ) : (
              <div className="mt-4 rounded-2xl border border-dashed border-line bg-[var(--surface-2)] p-4 text-center">
                <p className="text-sm font-semibold text-main">Your cart is empty</p>
                <p className="mt-1 text-xs leading-5 text-muted">Add a dish from the menu and it will appear here with live totals.</p>
              </div>
            )}
          </div>
          <p className="mt-3 px-1 text-[11px] leading-5 text-muted">
            Prices and totals are recalculated on the server when you place the order. Delivery ETA is always an estimate.
          </p>
        </aside>
      </div>

      {/* MOBILE CART BAR */}
      {sameRestaurant && cart.itemCount > 0 && (
        <div className="fixed inset-x-4 bottom-4 z-30 lg:hidden">
          <Link
            to="/customer/cart"
            className="flex items-center justify-between gap-3 rounded-2xl bg-navy-900 px-4 py-3.5 text-white shadow-lift dark:bg-tomato-500"
          >
            <span className="inline-flex items-center gap-2 text-sm font-bold">
              <ShoppingBag size={16} /> {cart.itemCount} item{cart.itemCount > 1 ? 's' : ''} · {formatCurrency(cart.total)}
            </span>
            <span className="inline-flex items-center gap-1 text-sm font-bold">
              View cart <ArrowRight size={15} />
            </span>
          </Link>
        </div>
      )}

      {loading && (
        <span className="sr-only">
          <Spinner /> Loading
        </span>
      )}
    </div>
  )
}
