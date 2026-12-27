import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ArrowRight,
  Bike,
  CheckCircle2,
  Clock3,
  IndianRupee,
  ListOrdered,
  MapPin,
  Radio,
  RefreshCw,
  Store,
  Timer,
  TrendingUp,
  Users,
  WifiOff,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import StatusBadge from '../../components/StatusBadge'
import Map from '../../components/Map'
import { CardsSkeleton, ErrorState, Skeleton } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import { useTracking } from '../../hooks/useTracking'
import adminService from '../../services/adminService'
import { toLatLng } from '../../utils/geo'
import { formatCurrency, formatDateTime, formatTime, shortId } from '../../utils/format'

const DONUT_COLORS = ['#16A34A', '#EF4444', '#F59E0B']
const TOOLTIP_STYLE = {
  background: 'var(--surface)',
  border: '1px solid var(--line)',
  borderRadius: 12,
  fontSize: 12,
  color: 'var(--text)',
}

export default function AdminDashboard() {
  const toast = useToast()
  const { socket } = useTracking()
  const [analytics, setAnalytics] = useState(null)
  const [live, setLive] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const reloadTimer = useRef(null)

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    try {
      const [analyticsRes, liveRes] = await Promise.all([adminService.analytics(), adminService.liveDispatch()])
      setAnalytics(analyticsRes)
      setLive(liveRes)
      setError('')
    } catch (err) {
      if (!silent) setError(err.message || 'Could not load the operations overview.')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!socket) return undefined
    const onDispatch = (payload) => {
      if (payload?.type === 'dispatch_exhausted') {
        toast.warning(`Order #${shortId(payload.orderId || '')} has no available rider. Dispatch attempts are exhausted.`)
      }
      window.clearTimeout(reloadTimer.current)
      reloadTimer.current = window.setTimeout(() => load({ silent: true }), 500)
    }
    socket.on('dispatch:update', onDispatch)
    return () => {
      socket.off('dispatch:update', onDispatch)
      window.clearTimeout(reloadTimer.current)
    }
  }, [socket, toast, load])

  const refresh = async () => {
    setRefreshing(true)
    await load({ silent: true })
    setRefreshing(false)
  }

  const cards = analytics?.cards
  const charts = analytics?.charts
  const ordersPerHour = charts?.ordersPerHour || []
  const completionData = (charts?.deliveryCompletionRate || []).filter((entry) => entry.value > 0)

  const markers = []
  for (const restaurant of live?.restaurants || []) {
    const position = toLatLng(restaurant.location)
    if (position) markers.push({ id: `rest-${restaurant.id}`, type: 'restaurant', position, title: restaurant.name, description: 'Restaurant kitchen' })
  }
  for (const rider of live?.riders || []) {
    const position = toLatLng(rider.location)
    if (!position) continue
    markers.push({
      id: `rider-${rider.id}`,
      type: rider.effectiveStatus === 'available' ? 'available' : rider.effectiveStatus === 'busy' ? 'busy' : 'offline',
      position,
      title: `${rider.name} · ${rider.effectiveStatus}`,
      description: `${rider.activeOrders}/${rider.capacity} active deliveries`,
      pulse: rider.effectiveStatus === 'busy',
    })
  }
  for (const order of live?.orders || []) {
    const position = toLatLng(order.deliveryLocation)
    if (position) {
      markers.push({
        id: `order-${order.id}`,
        type: 'destination',
        position,
        title: `Order #${shortId(order.id)} · ${order.status}`,
        description: order.riderName ? `Rider: ${order.riderName}` : 'Waiting for a rider',
      })
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Admin · Command centre"
        title="Operations overview"
        subtitle="City-wide view of orders, riders, revenue and live dispatch. Numbers come straight from MongoDB and update as events arrive."
        actions={
          <>
            <button type="button" onClick={refresh} disabled={refreshing} className="btn btn-secondary">
              <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link to="/admin/live-dispatch" className="btn btn-primary">
              <Radio size={16} /> Open live dispatch
            </Link>
          </>
        }
      />

      {error && !analytics ? (
        <ErrorState title="Operations overview unavailable" message={error} onRetry={() => load()} />
      ) : (
        <>
          {loading && !analytics ? (
            <CardsSkeleton count={8} />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard title="Total orders" value={cards?.totalOrders ?? 0} icon={ListOrdered} accent="navy" hint={`${cards?.cancelledOrders ?? 0} cancelled all time`} />
              <StatCard title="Active orders" value={cards?.activeOrders ?? 0} icon={Bike} accent="amber" hint="In kitchen or on the way" />
              <StatCard title="Completed orders" value={cards?.completedOrders ?? 0} icon={CheckCircle2} accent="green" hint="Delivered successfully" />
              <StatCard title="Total revenue" value={formatCurrency(cards?.totalRevenue ?? 0)} icon={IndianRupee} accent="red" hint={`${formatCurrency(cards?.todaysRevenue ?? 0)} today`} />
              <StatCard title="Available riders" value={cards?.availableRiders ?? 0} icon={Bike} accent="green" hint={`of ${cards?.totalRiders ?? 0} registered riders`} />
              <StatCard title="Busy riders" value={cards?.busyRiders ?? 0} icon={TrendingUp} accent="amber" hint="Online with active deliveries" />
              <StatCard title="Offline riders" value={cards?.offlineRiders ?? 0} icon={WifiOff} accent="slate" hint="Offline or silent for 60s+" />
              <StatCard title="Avg. delivery time" value={cards?.averageDeliveryTime ? `${cards.averageDeliveryTime} min` : '—'} icon={Clock3} accent="violet" hint="Delivered orders, last 14 days" />
            </div>
          )}

          {/* CHARTS ROW */}
          <div className="mt-6 grid gap-6 xl:grid-cols-[1.55fr_1fr]">
            <section className="card p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Last 24 hours</p>
                  <h2 className="mt-1 font-display text-lg font-bold text-main">Orders per hour</h2>
                </div>
                <Link to="/admin/analytics" className="btn btn-ghost btn-sm">
                  Full analytics <ArrowRight size={14} />
                </Link>
              </div>
              {loading && !analytics ? (
                <Skeleton className="h-[260px] w-full rounded-xl" />
              ) : (
                <div style={{ width: '100%', height: 260 }}>
                  <ResponsiveContainer>
                    <BarChart data={ordersPerHour} margin={{ top: 6, right: 6, left: -22, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="4 4" stroke="var(--line)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fill: 'var(--muted)', fontSize: 10 }} tickLine={false} axisLine={false} interval={2} tickFormatter={(value) => String(value).slice(0, 2)} />
                      <YAxis allowDecimals={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'var(--surface-2)' }} formatter={(value) => [value, 'Orders']} />
                      <Bar dataKey="orders" name="Orders" fill="#E53935" radius={[6, 6, 0, 0]} maxBarSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="card p-5 sm:p-6">
              <div className="mb-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Completion health</p>
                <h2 className="mt-1 font-display text-lg font-bold text-main">Delivery completion rate</h2>
              </div>
              {loading && !analytics ? (
                <Skeleton className="h-[260px] w-full rounded-xl" />
              ) : completionData.length === 0 ? (
                <div className="flex h-[260px] flex-col items-center justify-center rounded-2xl bg-[var(--surface-2)] px-5 text-center">
                  <CheckCircle2 size={26} className="text-tomato-500" />
                  <p className="mt-3 text-sm font-bold text-main">No completed or cancelled orders yet</p>
                  <p className="mt-1 text-xs text-muted">The completion rate appears once orders reach a final state.</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-4 sm:flex-row">
                  <div className="relative h-[180px] w-[180px] shrink-0">
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie data={completionData} dataKey="value" nameKey="name" innerRadius={58} outerRadius={82} paddingAngle={3} stroke="none">
                          {completionData.map((entry, index) => (
                            <Cell key={entry.name} fill={DONUT_COLORS[index % DONUT_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value, name) => [`${value} orders`, name]} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-display text-2xl font-extrabold text-main">
                        {cards?.completionRate === null || cards?.completionRate === undefined ? '—' : `${cards.completionRate}%`}
                      </span>
                      <span className="text-[10px] font-semibold text-muted">completed</span>
                    </div>
                  </div>
                  <div className="w-full space-y-2">
                    {(charts?.deliveryCompletionRate || []).map((entry, index) => (
                      <div key={entry.name} className="flex items-center justify-between gap-3 rounded-xl bg-[var(--surface-2)] px-3.5 py-2.5 text-xs">
                        <span className="inline-flex items-center gap-2 font-semibold text-main">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: DONUT_COLORS[index % DONUT_COLORS.length] }} />
                          {entry.name}
                        </span>
                        <span className="font-bold text-main">{entry.value}</span>
                      </div>
                    ))}
                    <p className="pt-1 text-[10px] leading-4 text-muted">Completion rate = delivered ÷ (delivered + cancelled).</p>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* LIVE MAP + RECENT ORDERS */}
          <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
            <section className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Real-time</p>
                  <h2 className="mt-1 font-display text-lg font-bold text-main">City map snapshot</h2>
                </div>
                <Link to="/admin/live-dispatch" className="btn btn-secondary btn-sm">
                  <Radio size={14} /> Live dispatch
                </Link>
              </div>
              {loading && !live ? (
                <Skeleton className="h-[330px] w-full rounded-none" />
              ) : (
                <>
                  <Map height="330px" markers={markers} fitKey={`overview-${live?.riders?.length || 0}-${live?.orders?.length || 0}`} className="rounded-none border-0" />
                  <div className="grid grid-cols-3 gap-2 border-t border-line p-4 sm:grid-cols-6">
                    {[
                      ['Available', live?.stats?.available ?? 0, 'bg-emerald-500'],
                      ['Busy', live?.stats?.busy ?? 0, 'bg-amber-500'],
                      ['Offline', live?.stats?.offline ?? 0, 'bg-slate-400'],
                      ['Active deliveries', live?.stats?.activeDeliveries ?? 0, 'bg-tomato-500'],
                      ['Waiting for rider', live?.stats?.waitingForRider ?? 0, 'bg-sky-500'],
                      ['Open offers', live?.stats?.openOffers ?? 0, 'bg-violet-500'],
                    ].map(([label, value, color]) => (
                      <div key={label} className="rounded-xl bg-[var(--surface-2)] px-3 py-2.5">
                        <p className="flex items-center gap-1.5 text-[10px] font-semibold text-muted">
                          <span className={`h-1.5 w-1.5 rounded-full ${color}`} /> {label}
                        </p>
                        <p className="mt-1 font-display text-lg font-extrabold text-main">{value}</p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>

            <section className="card overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Latest activity</p>
                  <h2 className="mt-1 font-display text-lg font-bold text-main">Recent orders</h2>
                </div>
                <Link to="/admin/orders" className="btn btn-ghost btn-sm">
                  All orders <ArrowRight size={14} />
                </Link>
              </div>
              {loading && !analytics ? (
                <div className="space-y-3 p-5">
                  {Array.from({ length: 5 }).map((_, index) => (
                    <Skeleton key={index} className="h-12 w-full" />
                  ))}
                </div>
              ) : (analytics?.recentOrders || []).length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                  <ListOrdered size={26} className="text-tomato-500" />
                  <p className="mt-3 text-sm font-bold text-main">No orders yet</p>
                  <p className="mt-1 text-xs text-muted">Orders placed through the customer storefront will appear here.</p>
                </div>
              ) : (
                <ul className="divide-y divide-[var(--line)]">
                  {analytics.recentOrders.slice(0, 6).map((order) => (
                    <li key={order.id} className="flex items-center gap-3 px-5 py-3.5">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--surface-2)] text-tomato-500">
                        <Store size={16} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-bold text-tomato-500">#{shortId(order.id)}</span>
                          <StatusBadge status={order.status} size="xs" />
                        </div>
                        <p className="mt-1 truncate text-xs font-semibold text-main">
                          {order.customer?.name || 'Customer'} · {order.restaurant?.name || 'Restaurant'}
                        </p>
                        <p className="mt-0.5 text-[10px] text-muted">{formatDateTime(order.createdAt)}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-display text-sm font-extrabold text-main">{formatCurrency(order.total, order.currency)}</p>
                        <p className="mt-0.5 text-[10px] capitalize text-muted">{order.paymentStatus}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="border-t border-line bg-[var(--surface-2)] px-5 py-3 text-[11px] text-muted">
                Auto-refreshed on dispatch, payment and order events · last synced {formatTime(analytics?.generatedAt || new Date())}
              </div>
            </section>
          </div>

          <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { to: '/admin/live-dispatch', icon: Radio, title: 'Live dispatch', text: 'Watch riders, offers and active deliveries on the map.' },
              { to: '/admin/riders', icon: Bike, title: 'Rider operations', text: 'Manage capacity, availability and account status.' },
              { to: '/admin/ai-operations', icon: Timer, title: 'AI operations', text: 'Classify delay reasons from real operational data.' },
              { to: '/admin/analytics', icon: TrendingUp, title: 'Analytics', text: 'Orders per hour, trends, utilization and delivery time.' },
            ].map((item) => {
              const Icon = item.icon
              return (
                <Link key={item.to} to={item.to} className="card card-hover group p-5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-tomato-50 text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300">
                      <Icon size={19} />
                    </span>
                    <ArrowRight size={16} className="text-muted transition group-hover:translate-x-0.5 group-hover:text-tomato-500" />
                  </div>
                  <h3 className="mt-4 font-display text-base font-bold text-main">{item.title}</h3>
                  <p className="mt-1 text-xs leading-5 text-muted">{item.text}</p>
                </Link>
              )
            })}
          </section>

          <p className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5"><Users size={13} className="text-tomato-500" /> {cards?.totalCustomers ?? 0} customers</span>
            <span className="inline-flex items-center gap-1.5"><Store size={13} className="text-tomato-500" /> {cards?.totalRestaurants ?? 0} restaurants</span>
            <span className="inline-flex items-center gap-1.5"><Bike size={13} className="text-tomato-500" /> {cards?.totalRiders ?? 0} riders</span>
            <span className="inline-flex items-center gap-1.5"><MapPin size={13} className="text-tomato-500" /> Coimbatore · 1 city</span>
          </p>
        </>
      )}
    </div>
  )
}
