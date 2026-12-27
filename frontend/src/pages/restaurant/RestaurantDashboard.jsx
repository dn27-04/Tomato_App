import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ArrowRight,
  Banana,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Flame,
  IndianRupee,
  PackageCheck,
  RefreshCw,
  Store,
  Timer,
  TrendingUp,
  Utensils,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import OrderCard from '../../components/OrderCard'
import StatusBadge from '../../components/StatusBadge'
import { CardsSkeleton, EmptyState, ErrorState, ListSkeleton, Skeleton } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import { useAuth } from '../../hooks/useAuth'
import { useTracking } from '../../hooks/useTracking'
import orderService from '../../services/orderService'
import restaurantService from '../../services/restaurantService'
import { formatCurrency, shortId } from '../../utils/format'

const STATUS_ROWS = [
  { key: 'PLACED', label: 'Placed', bar: 'bg-sky-500' },
  { key: 'ACCEPTED', label: 'Preparing', bar: 'bg-violet-500' },
  { key: 'READY', label: 'Ready', bar: 'bg-amber-500' },
  { key: 'PICKED_UP', label: 'Picked up', bar: 'bg-blue-500' },
  { key: 'DELIVERED', label: 'Delivered', bar: 'bg-emerald-500' },
  { key: 'CANCELLED', label: 'Cancelled', bar: 'bg-red-500' },
]

function greeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

export default function RestaurantDashboard() {
  const { user } = useAuth()
  const toast = useToast()
  const { socket } = useTracking()
  const [analytics, setAnalytics] = useState(null)
  const [restaurant, setRestaurant] = useState(null)
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyAction, setBusyAction] = useState('')
  const [toggling, setToggling] = useState(false)
  const reloadTimer = useRef(null)

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    try {
      const [analyticsRes, ordersRes] = await Promise.all([
        restaurantService.analytics(),
        orderService.list({ limit: 6, sort: 'newest' }),
      ])
      setAnalytics(analyticsRes)
      setRestaurant(analyticsRes.restaurant)
      setOrders(ordersRes.orders || [])
      setError('')
    } catch (err) {
      if (!silent) setError(err.message || 'Could not load the kitchen overview.')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Real-time kitchen notifications.
  useEffect(() => {
    if (!socket) return undefined
    const scheduleReload = () => {
      window.clearTimeout(reloadTimer.current)
      reloadTimer.current = window.setTimeout(() => load({ silent: true }), 350)
    }
    const onRestaurantEvent = (payload) => {
      const order = payload?.order
      if (payload?.type === 'new_order' && order) {
        toast.info(`New order #${shortId(order.id)} received from ${order.customer?.name || 'a customer'}.`)
      } else if (payload?.type === 'payment_update' && order) {
        if (/paid|succeed|success/i.test(String(payload.eventType || ''))) {
          toast.success(`Payment confirmed for order #${shortId(order.id)}. You can start preparing it.`)
        }
      }
      scheduleReload()
    }
    socket.on('restaurant:order', onRestaurantEvent)
    return () => {
      socket.off('restaurant:order', onRestaurantEvent)
      window.clearTimeout(reloadTimer.current)
    }
  }, [socket, toast, load])

  const toggleKitchen = async () => {
    if (!restaurant) return
    setToggling(true)
    try {
      const data = await restaurantService.updateMe({ isAvailable: !restaurant.isAvailable })
      setRestaurant(data.restaurant)
      toast.success(data.restaurant.isAvailable ? 'Kitchen is now open and accepting orders.' : 'Kitchen is now closed. New orders cannot be placed.')
      void load({ silent: true })
    } catch (err) {
      toast.error(err.message || 'Could not update kitchen availability.')
    } finally {
      setToggling(false)
    }
  }

  const statusAction = (order) => {
    if (order.status === 'PLACED' && order.paymentStatus === 'paid') return { label: 'Accept order', next: 'ACCEPTED' }
    if (order.status === 'ACCEPTED') return { label: 'Mark as READY', next: 'READY' }
    return null
  }

  const runAction = async (order, next) => {
    setBusyAction(`${order.id}:${next}`)
    try {
      await orderService.updateStatus(order.id, next)
      toast.success(next === 'READY' ? `Order #${shortId(order.id)} is READY. The nearest rider is being requested.` : `Order #${shortId(order.id)} accepted.`)
      await load({ silent: true })
    } catch (err) {
      toast.error(err.message || 'Could not update the order.')
    } finally {
      setBusyAction('')
    }
  }

  const cards = analytics?.cards
  const totalForBar = cards?.totalOrders || 0
  const breakdown = Object.fromEntries((analytics?.statusBreakdown || []).map((row) => [row.status, row.count]))
  const trend = analytics?.revenueTrend || []

  return (
    <div>
      <PageHeader
        eyebrow={`${greeting()} · Kitchen`}
        title={restaurant?.name || `${greeting()}, ${(user?.name || 'Chef').split(' ')[0]}`}
        subtitle={
          restaurant?.isAvailable
            ? 'Your kitchen is open. New paid orders arrive here in real time, and READY orders are dispatched to the nearest rider automatically.'
            : 'Your kitchen is currently closed. Customers can browse your menu but cannot place new orders.'
        }
        actions={
          <>
            {restaurant && (
              <button type="button" onClick={toggleKitchen} disabled={toggling} className="btn btn-secondary">
                <Store size={15} /> {toggling ? 'Saving…' : restaurant.isAvailable ? 'Close kitchen' : 'Open kitchen'}
              </button>
            )}
            <button type="button" onClick={() => load()} className="btn btn-secondary" disabled={loading}>
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link to="/restaurant/orders" className="btn btn-primary">
              <ClipboardList size={16} /> Manage orders
            </Link>
          </>
        }
      />

      {error && !analytics ? (
        <ErrorState title="Kitchen overview unavailable" message={error} onRetry={() => load()} />
      ) : (
        <>
          {!loading && restaurant && (
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <StatusBadge status={restaurant.isAvailable ? 'Open' : 'Closed'} />
              <span className="text-xs text-muted">
                {restaurant.cuisine} · {restaurant.prepTimeMinutes || 15} min prep target · {formatCurrency(restaurant.deliveryFee || 0)} delivery fee
              </span>
            </div>
          )}

          {loading && !analytics ? (
            <CardsSkeleton count={6} className="xl:grid-cols-3 2xl:grid-cols-6" />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
              <StatCard title="Total orders" value={cards?.totalOrders ?? 0} icon={ClipboardList} accent="navy" hint="All time" />
              <StatCard title="Pending orders" value={cards?.pendingOrders ?? 0} icon={Timer} accent="blue" hint="Awaiting payment or acceptance" />
              <StatCard title="Preparing orders" value={cards?.preparingOrders ?? 0} icon={Flame} accent="violet" hint="Accepted by the kitchen" />
              <StatCard title="Ready orders" value={cards?.readyOrders ?? 0} icon={PackageCheck} accent="amber" hint="Waiting for rider pickup" />
              <StatCard title="Completed orders" value={cards?.completedOrders ?? 0} icon={CheckCircle2} accent="green" hint={`${cards?.completionRate ?? 0}% completion rate`} />
              <StatCard title="Today's revenue" value={formatCurrency(cards?.todaysRevenue ?? 0)} icon={IndianRupee} accent="red" hint={`${cards?.todaysOrders ?? 0} paid orders today`} />
            </div>
          )}

          {/* CHARTS + KITCHEN STATUS */}
          <div className="mt-6 grid gap-6 xl:grid-cols-[1.55fr_1fr]">
            <section className="card p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Last 7 days</p>
                  <h2 className="mt-1 font-display text-lg font-bold text-main">Revenue &amp; order trend</h2>
                </div>
                <div className="flex items-center gap-4 text-[11px] font-semibold text-muted">
                  <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-tomato-500" /> Revenue</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-navy-900 dark:bg-white" /> Orders</span>
                </div>
              </div>
              {loading && !analytics ? (
                <Skeleton className="h-[270px] w-full rounded-xl" />
              ) : (
                <div style={{ width: '100%', height: 270 }}>
                  <ResponsiveContainer>
                    <ComposedChart data={trend} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                      <defs>
                        <linearGradient id="restRevenue" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#E53935" stopOpacity={0.34} />
                          <stop offset="100%" stopColor="#E53935" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="4 4" stroke="var(--line)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fill: 'var(--muted)', fontSize: 11 }} tickLine={false} axisLine={false} />
                      <YAxis yAxisId="revenue" tick={{ fill: 'var(--muted)', fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(value) => `₹${value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value}`} />
                      <YAxis yAxisId="orders" orientation="right" allowDecimals={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickLine={false} axisLine={false} />
                      <Tooltip
                        contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, fontSize: 12, color: 'var(--text)' }}
                        formatter={(value, name) => (name === 'Revenue' ? [formatCurrency(value), name] : [value, name])}
                      />
                      <Area yAxisId="revenue" type="monotone" dataKey="revenue" name="Revenue" stroke="#E53935" strokeWidth={2.5} fill="url(#restRevenue)" />
                      <Line yAxisId="orders" type="monotone" dataKey="orders" name="Orders" stroke="var(--text)" strokeWidth={2.2} dot={{ r: 3, fill: '#172033', strokeWidth: 0 }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="card p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Live pipeline</p>
                  <h2 className="mt-1 font-display text-lg font-bold text-main">Kitchen status breakdown</h2>
                </div>
                <span className="rounded-lg bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-bold text-main">{totalForBar} orders</span>
              </div>
              {loading && !analytics ? (
                <div className="space-y-4">
                  {Array.from({ length: 6 }).map((_, index) => (
                    <Skeleton key={index} className="h-8 w-full" />
                  ))}
                </div>
              ) : (
                <div className="space-y-3.5">
                  {STATUS_ROWS.map((row) => {
                    const count = breakdown[row.key] || 0
                    const width = totalForBar ? Math.round((count / totalForBar) * 100) : 0
                    return (
                      <div key={row.key}>
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="font-semibold text-main">{row.label}</span>
                          <span className="text-muted">
                            <strong className="text-main">{count}</strong> · {width}%
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--surface-2)]">
                          <div className={`h-full rounded-full ${row.bar}`} style={{ width: `${width}%` }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          </div>

          {/* TOP ITEMS + RECENT ORDERS */}
          <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1.55fr]">
            <section className="card p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Best sellers</p>
                  <h2 className="mt-1 font-display text-lg font-bold text-main">Top menu items</h2>
                </div>
                <Link to="/restaurant/analytics" className="btn btn-ghost btn-sm">
                  Analytics <ArrowRight size={14} />
                </Link>
              </div>
              {loading && !analytics ? (
                <div className="space-y-3">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <Skeleton key={index} className="h-12 w-full" />
                  ))}
                </div>
              ) : analytics?.topItems?.length ? (
                <div className="space-y-2.5">
                  {analytics.topItems.slice(0, 5).map((item, index) => (
                    <div key={item.name} className="flex items-center gap-3 rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
                      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg font-display text-xs font-extrabold ${index === 0 ? 'bg-tomato-500 text-white' : 'bg-[var(--surface)] text-muted'}`}>
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-main">{item.name}</p>
                        <p className="text-[11px] text-muted">{item.quantity} sold</p>
                      </div>
                      <span className="shrink-0 text-sm font-bold text-main">{formatCurrency(item.revenue)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState icon={Utensils} title="No sales data yet" description="Once orders are delivered, your best-selling dishes will appear here." className="py-8" />
              )}
            </section>

            <section>
              <div className="mb-4 flex items-end justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Incoming &amp; recent</p>
                  <h2 className="mt-1 font-display text-lg font-bold text-main">Latest orders</h2>
                </div>
                <Link to="/restaurant/orders" className="btn btn-ghost btn-sm">
                  All orders <ArrowRight size={14} />
                </Link>
              </div>
              {loading && !analytics ? (
                <ListSkeleton rows={3} />
              ) : orders.length === 0 ? (
                <div className="card">
                  <EmptyState icon={ClipboardList} title="No orders yet" description="When customers place paid orders, they will show up here instantly." className="py-10" />
                </div>
              ) : (
                <div className="space-y-3">
                  {orders.slice(0, 4).map((order) => {
                    const action = statusAction(order)
                    const pendingPayment = order.status === 'PLACED' && order.paymentStatus !== 'paid'
                    return (
                      <OrderCard
                        key={order.id}
                        order={order}
                        showCustomer
                        actions={
                          <>
                            {pendingPayment && (
                              <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                                <Clock3 size={13} /> Awaiting payment confirmation
                              </span>
                            )}
                            {action && (
                              <button
                                type="button"
                                onClick={() => runAction(order, action.next)}
                                disabled={busyAction === `${order.id}:${action.next}`}
                                className="btn btn-primary btn-sm"
                              >
                                <CheckCircle2 size={14} /> {busyAction === `${order.id}:${action.next}` ? 'Updating…' : action.label}
                              </button>
                            )}
                            {order.status === 'READY' && order.riderId && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                Rider assigned{order.rider?.name ? `: ${order.rider.name}` : ''}
                              </span>
                            )}
                            {order.status === 'READY' && !order.riderId && (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                <TrendingUp size={13} /> Dispatching nearest rider…
                              </span>
                            )}
                            <Link to="/restaurant/orders" className="btn btn-secondary btn-sm ml-auto">
                              Open orders
                            </Link>
                          </>
                        }
                      />
                    )
                  })}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  )
}
