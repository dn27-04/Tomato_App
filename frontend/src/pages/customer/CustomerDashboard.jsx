import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Bot,
  Bike,
  ClipboardList,
  Clock3,
  MapPin,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Utensils,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import OrderCard from '../../components/OrderCard'
import StatusBadge from '../../components/StatusBadge'
import { CardsSkeleton, EmptyState, ErrorState, ListSkeleton, Skeleton } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import { useAuth } from '../../hooks/useAuth'
import { useCart } from '../../context/CartContext'
import orderService from '../../services/orderService'
import { formatCurrency, formatTime, ORDER_STEPS } from '../../utils/format'

const ACTIVE_STATUSES = ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP']
const STEP_LABELS = ['Placed', 'Preparing', 'Ready', 'Picked up', 'Delivered']

function greeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

export default function CustomerDashboard() {
  const { user } = useAuth()
  const cart = useCart()
  const toast = useToast()
  const [orders, setOrders] = useState([])
  const [ordersTotal, setOrdersTotal] = useState(0)
  const [restaurants, setRestaurants] = useState([])
  const [popular, setPopular] = useState([])
  const [tracking, setTracking] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [ordersRes, restaurantsRes, popularRes] = await Promise.all([
        orderService.list({ limit: 20, sort: 'newest' }),
        orderService.restaurants({ limit: 6, available: 'true' }),
        orderService.popularItems(6).catch(() => ({ popularItems: [] })),
      ])
      const nextOrders = ordersRes.orders || []
      setOrders(nextOrders)
      setOrdersTotal(ordersRes.pagination?.total ?? ordersRes.total ?? nextOrders.length)
      setRestaurants(restaurantsRes.restaurants || [])
      setPopular(popularRes.popularItems || [])
      const active = nextOrders.find((order) => ACTIVE_STATUSES.includes(order.status))
      if (active) {
        orderService
          .track(active.id)
          .then((data) => setTracking(data.tracking || data))
          .catch(() => setTracking(null))
      } else {
        setTracking(null)
      }
    } catch (err) {
      setError(err.message || 'Could not load your dashboard.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const activeOrder = orders.find((order) => ACTIVE_STATUSES.includes(order.status)) || null
  const activeCount = orders.filter((order) => ACTIVE_STATUSES.includes(order.status)).length
  const snapshot = activeOrder && tracking && String(tracking.orderId) === String(activeOrder.id) ? tracking : null
  const stageIndex = activeOrder ? ORDER_STEPS.indexOf(activeOrder.status) : -1
  const firstName = (user?.name || 'there').split(' ')[0]

  const addPopular = (item) => {
    if (!item.isAvailable) {
      toast.info(`${item.name} is currently unavailable.`)
      return
    }
    const otherRestaurant = cart.restaurant && cart.restaurant.id !== item.restaurant.id && cart.items.length > 0
    cart.addItem(
      item.restaurant,
      { id: item.menuItemId, name: item.name, price: item.price, image: item.image || item.restaurant.image || '' },
      1,
    )
    toast.success(
      otherRestaurant
        ? `Cart switched to ${item.restaurant.name}. ${item.name} added.`
        : `${item.name} added to your cart.`,
    )
  }

  return (
    <div>
      <PageHeader
        eyebrow={greeting()}
        title={`${greeting()}, ${firstName}!`}
        subtitle="Here is what is cooking around you and where your latest order stands."
        actions={
          <>
            <button type="button" onClick={load} className="btn btn-secondary" disabled={loading}>
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link to="/customer/restaurants" className="btn btn-primary">
              <Utensils size={16} /> Browse restaurants
            </Link>
          </>
        }
      />

      {error ? (
        <ErrorState title="Dashboard unavailable" message={error} onRetry={load} />
      ) : (
        <>
          {loading ? (
            <CardsSkeleton />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard title="Active orders" value={activeCount} icon={Bike} accent="red" hint="Being prepared or delivered" />
              <StatCard title="Total orders" value={ordersTotal} icon={ClipboardList} accent="navy" hint="All time with Tomato" />
              <StatCard title="Items in cart" value={cart.itemCount} icon={ShoppingBag} accent="amber" hint={cart.restaurant?.name || 'Your cart is empty'} />
              <StatCard title="Cart total" value={formatCurrency(cart.total)} icon={Utensils} accent="green" hint="Taxes and delivery included" />
            </div>
          )}

          {/* ACTIVE ORDER */}
          <section className="mt-6">
            {loading ? (
              <div className="card space-y-4 p-6">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-7 w-64" />
                <Skeleton className="h-2.5 w-full" />
                <Skeleton className="h-11 w-40 rounded-xl" />
              </div>
            ) : activeOrder ? (
              <div className="relative overflow-hidden rounded-3xl bg-navy-900 p-6 text-white shadow-lift sm:p-7">
                <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-tomato-500/30 blur-3xl" />
                <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-amber-400/10 blur-3xl" />
                <div className="relative">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-white/85">
                      <span className="relative flex h-1.5 w-1.5">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-tomato-400" />
                        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-tomato-400" />
                      </span>
                      Active order
                    </span>
                    <StatusBadge status={activeOrder.status} label={activeOrder.status === 'ACCEPTED' ? 'Preparing' : undefined} size="xs" />
                    <StatusBadge status={activeOrder.paymentStatus} size="xs" dot={false} />
                  </div>
                  <div className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
                    <div className="min-w-0">
                      <h2 className="font-display text-2xl font-extrabold tracking-tight sm:text-[1.7rem]">
                        {activeOrder.restaurant?.name || 'Your order'}
                      </h2>
                      <p className="mt-1.5 max-w-xl truncate text-sm text-slate-300">
                        {(activeOrder.items || []).map((item) => `${item.quantity}× ${item.name}`).join(', ')}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300">
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin size={13} className="text-tomato-300" /> {activeOrder.deliveryAddress}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <Clock3 size={13} className="text-tomato-300" /> Placed at {formatTime(activeOrder.createdAt)}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2.5">
                      {activeOrder.status === 'PLACED' && activeOrder.paymentStatus !== 'paid' && (
                        <Link to={`/customer/orders/${activeOrder.id}/confirmation`} className="btn bg-amber-400 text-navy-900 hover:bg-amber-300">
                          Complete payment <ArrowRight size={15} />
                        </Link>
                      )}
                      <Link to={`/customer/tracking/${activeOrder.id}`} className="btn bg-white text-navy-900 hover:bg-slate-100">
                        Track order <ArrowRight size={15} />
                      </Link>
                    </div>
                  </div>

                  <div className="mt-7">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                          {snapshot?.rider ? 'Estimated arrival' : 'Estimated delivery window'}
                        </p>
                        <p className="mt-1 font-display text-xl font-bold">
                          {activeOrder.status === 'PLACED' && activeOrder.paymentStatus !== 'paid'
                            ? 'Waiting for payment'
                            : snapshot?.etaMinutes
                              ? `About ${snapshot.etaMinutes} min`
                              : 'Calculating…'}
                          {snapshot?.estimatedArrival && activeOrder.status !== 'PLACED' && (
                            <span className="ml-2 text-sm font-medium text-slate-300">· around {formatTime(snapshot.estimatedArrival)}</span>
                          )}
                        </p>
                      </div>
                      {snapshot?.rider && (
                        <div className="hidden items-center gap-2 rounded-2xl bg-white/10 px-3.5 py-2.5 text-left sm:flex">
                          <span className="grid h-9 w-9 place-items-center rounded-xl bg-tomato-500">
                            <Bike size={17} />
                          </span>
                          <div>
                            <p className="text-xs font-bold">{snapshot.rider.name}</p>
                            <p className="text-[10px] text-slate-300">Your rider</p>
                          </div>
                        </div>
                      )}
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-400">ETA is an estimate based on distance and an assumed average speed.</p>
                    <div className="mt-4 grid grid-cols-5 gap-1.5">
                      {STEP_LABELS.map((label, index) => (
                        <div key={label}>
                          <div className={`h-1.5 rounded-full ${index <= stageIndex ? 'bg-gradient-to-r from-tomato-400 to-amber-300' : 'bg-white/10'}`} />
                          <p className={`mt-2 truncate text-[10px] font-semibold sm:text-[11px] ${index <= stageIndex ? 'text-white' : 'text-slate-500'}`}>
                            {label}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="card flex flex-col items-start justify-between gap-5 overflow-hidden p-6 sm:flex-row sm:items-center sm:p-7">
                <div className="flex items-start gap-4">
                  <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-tomato-50 text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300">
                    <Utensils size={25} />
                  </span>
                  <div>
                    <h2 className="font-display text-xl font-bold text-main">Nothing on the way right now.</h2>
                    <p className="mt-1.5 max-w-lg text-sm leading-6 text-muted">
                      Hungry? Fresh menus from kitchens near you are waiting. Your active order and live ETA will appear here once you place one.
                    </p>
                  </div>
                </div>
                <Link to="/customer/restaurants" className="btn btn-primary shrink-0">
                  Find something tasty <ArrowRight size={16} />
                </Link>
              </div>
            )}
          </section>

          {/* FEATURED RESTAURANTS */}
          <section className="mt-9">
            <div className="mb-4 flex items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-tomato-500">Featured kitchens</p>
                <h2 className="mt-1 font-display text-xl font-bold text-main">Restaurants open near you</h2>
              </div>
              <Link to="/customer/restaurants" className="btn btn-ghost btn-sm shrink-0">
                View all <ArrowRight size={14} />
              </Link>
            </div>
            {loading ? (
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="card overflow-hidden">
                    <Skeleton className="h-40 w-full rounded-none" />
                    <div className="space-y-2.5 p-4">
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : restaurants.length ? (
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {restaurants.map((restaurant) => (
                  <Link
                    key={restaurant.id}
                    to={`/customer/restaurants/${restaurant.id}`}
                    className="card card-hover group overflow-hidden"
                  >
                    <div className="relative h-40 overflow-hidden bg-[var(--surface-2)]">
                      {restaurant.image ? (
                        <img
                          src={restaurant.image}
                          alt={restaurant.name}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div className="grid h-full w-full place-items-center bg-gradient-to-br from-tomato-500/15 to-amber-400/10 text-tomato-500">
                          <Store size={38} strokeWidth={1.5} />
                        </div>
                      )}
                      <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-navy-900 shadow-sm">
                        <Star size={12} className="fill-amber-400 text-amber-400" />
                        {Number(restaurant.rating || 0) > 0 ? Number(restaurant.rating).toFixed(1) : 'New'}
                      </span>
                      <span className="absolute right-3 top-3">
                        <StatusBadge status={restaurant.isAvailable ? 'Open' : 'Closed'} size="xs" dot={false} />
                      </span>
                    </div>
                    <div className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate font-display text-base font-bold text-main">{restaurant.name}</h3>
                          <p className="mt-0.5 truncate text-xs text-muted">
                            {restaurant.cuisine} · {(restaurant.menu || []).length} menu items
                          </p>
                        </div>
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--surface-2)] text-muted transition group-hover:bg-tomato-500 group-hover:text-white">
                          <ArrowRight size={15} />
                        </span>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-muted">
                        <span className="inline-flex items-center gap-1">
                          <Clock3 size={12} /> {restaurant.prepTimeMinutes || 15} min prep
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Bike size={12} /> {Number(restaurant.deliveryFee || 0) === 0 ? 'Free delivery' : `${formatCurrency(restaurant.deliveryFee)} delivery`}
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="card">
                <EmptyState
                  icon={Store}
                  title="No open restaurants yet"
                  description="Our kitchens are not accepting orders at the moment. Please check back shortly."
                />
              </div>
            )}
          </section>

          {/* POPULAR ITEMS */}
          <section className="mt-9">
            <div className="mb-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-tomato-500">Most ordered</p>
              <h2 className="mt-1 font-display text-xl font-bold text-main">Popular food items</h2>
            </div>
            {loading ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="card flex gap-4 p-4">
                    <Skeleton className="h-20 w-20 shrink-0 rounded-xl" />
                    <div className="flex-1 space-y-2.5">
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="h-3 w-1/2" />
                      <Skeleton className="h-7 w-20 rounded-lg" />
                    </div>
                  </div>
                ))}
              </div>
            ) : popular.length ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {popular.map((item) => (
                  <div key={item.menuItemId} className="card card-hover flex gap-4 p-4">
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-2)]">
                      {item.image ? (
                        <img src={item.image} alt={item.name} loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <span className="grid h-full w-full place-items-center text-tomato-500">
                          <Utensils size={22} />
                        </span>
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="truncate text-sm font-bold text-main">{item.name}</h3>
                        <span className="shrink-0 font-display text-sm font-extrabold text-main">{formatCurrency(item.price)}</span>
                      </div>
                      <Link
                        to={`/customer/restaurants/${item.restaurant?.id}`}
                        className="mt-0.5 truncate text-[11px] font-medium text-muted transition hover:text-tomato-500"
                      >
                        {item.restaurant?.name}
                      </Link>
                      <p className="mt-1 text-[11px] text-muted">{item.quantitySold} ordered</p>
                      <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                        <span className="inline-flex items-center gap-1 text-[10px] text-muted">
                          <Sparkles size={11} className="text-amber-500" /> Popular pick
                        </span>
                        <button
                          type="button"
                          onClick={() => addPopular(item)}
                          disabled={!item.isAvailable}
                          className="btn btn-primary btn-sm"
                        >
                          <Plus size={14} /> {item.isAvailable ? 'Add' : 'Unavailable'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="card">
                <EmptyState
                  icon={Utensils}
                  title="No popular items yet"
                  description="Once customers start ordering, the most-loved dishes will show up here."
                  action={
                    <Link to="/customer/restaurants" className="btn btn-secondary btn-sm">
                      Explore menus
                    </Link>
                  }
                />
              </div>
            )}
          </section>

          {/* RECENT ORDERS + SUPPORT */}
          <section className="mt-9 grid gap-6 xl:grid-cols-[1.55fr_1fr]">
            <div>
              <div className="mb-4 flex items-end justify-between gap-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-tomato-500">Latest activity</p>
                  <h2 className="mt-1 font-display text-xl font-bold text-main">Recent orders</h2>
                </div>
                <Link to="/customer/orders" className="btn btn-ghost btn-sm shrink-0">
                  All orders <ArrowRight size={14} />
                </Link>
              </div>
              {loading ? (
                <ListSkeleton rows={3} />
              ) : orders.length ? (
                <div className="space-y-3">
                  {orders.slice(0, 4).map((order) => {
                    const active = ACTIVE_STATUSES.includes(order.status)
                    return (
                      <OrderCard
                        key={order.id}
                        order={order}
                        to={active ? `/customer/tracking/${order.id}` : `/customer/orders/${order.id}/confirmation`}
                      />
                    )
                  })}
                </div>
              ) : (
                <div className="card">
                  <EmptyState
                    icon={ClipboardList}
                    title="No orders yet"
                    description="Your first Tomato order is only a few taps away."
                    action={
                      <Link to="/customer/restaurants" className="btn btn-primary">
                        Browse restaurants
                      </Link>
                    }
                  />
                </div>
              )}
            </div>

            <div className="space-y-4">
              <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-violet-600 via-tomato-500 to-orange-500 p-6 text-white shadow-lift">
                <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold backdrop-blur">
                  <Bot size={13} /> Gemini AI support
                </span>
                <h3 className="mt-4 font-display text-xl font-extrabold leading-tight">A question about your order?</h3>
                <p className="mt-2 text-sm leading-6 text-white/85">
                  Ask where your food is, whether a rider accepted, or what the estimated arrival is. Answers come from your real order data.
                </p>
                <Link to="/customer/support" className="btn mt-5 bg-white text-tomato-600 hover:bg-tomato-50">
                  Ask Tomato AI <ArrowRight size={15} />
                </Link>
              </div>

              {cart.items.length > 0 && (
                <div className="card p-5">
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300">
                      <ShoppingBag size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-main">Your cart is waiting</p>
                      <p className="truncate text-xs text-muted">
                        {cart.itemCount} item{cart.itemCount > 1 ? 's' : ''} from {cart.restaurant?.name}
                      </p>
                    </div>
                    <span className="font-display text-base font-extrabold text-main">{formatCurrency(cart.total)}</span>
                  </div>
                  <Link to="/customer/cart" className="btn btn-secondary mt-4 w-full">
                    Review cart & checkout <ArrowRight size={15} />
                  </Link>
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
