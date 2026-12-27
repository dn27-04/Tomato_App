import { useCallback, useEffect, useState } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  BarChart3,
  Bike,
  CheckCircle2,
  Clock3,
  IndianRupee,
  ListOrdered,
  RefreshCw,
  Timer,
  TrendingUp,
  WifiOff,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import { CardsSkeleton, EmptyState, ErrorState, Skeleton } from '../../components/Loading'
import adminService from '../../services/adminService'
import { formatCurrency, formatDateTime } from '../../utils/format'

const COMPLETION_COLORS = ['#16A34A', '#EF4444', '#F59E0B']
const TOOLTIP_STYLE = {
  background: 'var(--surface)',
  border: '1px solid var(--line)',
  borderRadius: 12,
  fontSize: 12,
  color: 'var(--text)',
}
const AXIS_TICK = { fill: 'var(--muted)', fontSize: 11 }

function ChartCard({ eyebrow, title, subtitle, children, className = '' }) {
  return (
    <section className={`card p-5 sm:p-6 ${className}`}>
      <div className="mb-4">
        {eyebrow && <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">{eyebrow}</p>}
        <h2 className="mt-1 font-display text-lg font-bold text-main">{title}</h2>
        {subtitle && <p className="mt-1 text-xs leading-5 text-muted">{subtitle}</p>}
      </div>
      {children}
    </section>
  )
}

function ChartSkeleton() {
  return <Skeleton className="h-[270px] w-full rounded-xl" />
}

export default function AdminAnalytics() {
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setAnalytics(await adminService.analytics())
    } catch (err) {
      setError(err.message || 'Could not load analytics.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const cards = analytics?.cards
  const charts = analytics?.charts
  const ordersPerHour = charts?.ordersPerHour || []
  const dailyOrders = charts?.dailyOrders || []
  const revenueTrends = charts?.revenueTrends || []
  const riderUtilization = charts?.riderUtilization || []
  const completionRaw = charts?.deliveryCompletionRate || []
  const completionData = completionRaw.filter((entry) => entry.value > 0)
  const completionTotal = completionRaw.reduce((sum, entry) => sum + entry.value, 0)
  const averageDeliveryTime = charts?.averageDeliveryTime || []
  const busy = loading && !analytics

  return (
    <div>
      <PageHeader
        eyebrow="Admin · Analytics"
        title="Platform analytics"
        subtitle="Orders, revenue, rider utilization and delivery performance computed from actual Tomato records. All times use Asia/Kolkata."
        actions={
          <button type="button" onClick={load} disabled={loading} className="btn btn-secondary">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      {error && !analytics ? (
        <ErrorState title="Analytics unavailable" message={error} onRetry={load} />
      ) : (
        <>
          {busy ? (
            <CardsSkeleton count={8} />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard title="Total orders" value={cards?.totalOrders ?? 0} icon={ListOrdered} accent="navy" hint={`${cards?.cancelledOrders ?? 0} cancelled`} />
              <StatCard title="Active orders" value={cards?.activeOrders ?? 0} icon={Bike} accent="amber" hint="Currently in progress" />
              <StatCard title="Completed orders" value={cards?.completedOrders ?? 0} icon={CheckCircle2} accent="green" hint="Delivered all time" />
              <StatCard title="Total revenue" value={formatCurrency(cards?.totalRevenue ?? 0)} icon={IndianRupee} accent="red" hint={`${formatCurrency(cards?.todaysRevenue ?? 0)} today`} />
              <StatCard title="Available riders" value={cards?.availableRiders ?? 0} icon={Bike} accent="green" hint={`of ${cards?.totalRiders ?? 0} riders`} />
              <StatCard title="Busy riders" value={cards?.busyRiders ?? 0} icon={TrendingUp} accent="amber" hint="On active deliveries" />
              <StatCard title="Offline riders" value={cards?.offlineRiders ?? 0} icon={WifiOff} accent="slate" hint="Offline or silent 60s+" />
              <StatCard title="Avg. delivery time" value={cards?.averageDeliveryTime ? `${cards.averageDeliveryTime} min` : '—'} icon={Clock3} accent="violet" hint="Delivered in last 14 days" />
            </div>
          )}

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.45fr_1fr]">
            <ChartCard eyebrow="Last 24 hours" title="Orders per hour" subtitle="Order volume by hour of day (IST).">
              {busy ? (
                <ChartSkeleton />
              ) : (
                <div style={{ width: '100%', height: 280 }}>
                  <ResponsiveContainer>
                    <BarChart data={ordersPerHour} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="ordersBar" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#E53935" stopOpacity={0.95} />
                          <stop offset="100%" stopColor="#F59E0B" stopOpacity={0.75} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="4 4" stroke="var(--line)" vertical={false} />
                      <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} interval={1} tickFormatter={(value) => String(value).slice(0, 2)} />
                      <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'var(--surface-2)' }} formatter={(value) => [value, 'Orders']} labelFormatter={(label) => `Hour ${label} IST`} />
                      <Bar dataKey="orders" name="Orders" fill="url(#ordersBar)" radius={[6, 6, 0, 0]} maxBarSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </ChartCard>

            <ChartCard eyebrow="Final states" title="Delivery completion rate" subtitle="Delivered ÷ (delivered + cancelled). In-progress orders are shown separately.">
              {busy ? (
                <ChartSkeleton />
              ) : completionData.length === 0 ? (
                <EmptyState icon={BarChart3} title="No completed or cancelled orders yet" description="The completion split appears once orders reach a final state." className="py-8" />
              ) : (
                <>
                  <div className="relative mx-auto" style={{ width: '100%', height: 210 }}>
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie data={completionData} dataKey="value" nameKey="name" innerRadius={62} outerRadius={92} paddingAngle={3} stroke="none">
                          {completionData.map((entry) => (
                            <Cell key={entry.name} fill={COMPLETION_COLORS[completionRaw.findIndex((raw) => raw.name === entry.name)] || '#64748B'} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value, name) => [`${value} orders`, name]} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-display text-2xl font-extrabold text-main">
                        {cards?.completionRate === null || cards?.completionRate === undefined ? '—' : `${cards.completionRate}%`}
                      </span>
                      <span className="text-[10px] font-semibold text-muted">completion rate</span>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {completionRaw.map((entry, index) => (
                      <div key={entry.name} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-2)] px-3 py-2 text-[11px]">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-main">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: COMPLETION_COLORS[index] || '#64748B' }} />
                          {entry.name}
                        </span>
                        <span className="font-bold text-main">{entry.value}</span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-[11px] text-muted">Total orders in these buckets: {completionTotal}</p>
                </>
              )}
            </ChartCard>
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.45fr_1fr]">
            <ChartCard eyebrow="Last 14 days" title="Revenue trend" subtitle="Revenue from paid orders, grouped by day (IST).">
              {busy ? (
                <ChartSkeleton />
              ) : (
                <div style={{ width: '100%', height: 280 }}>
                  <ResponsiveContainer>
                    <AreaChart data={revenueTrends} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                      <defs>
                        <linearGradient id="adminRevenue" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#E53935" stopOpacity={0.38} />
                          <stop offset="100%" stopColor="#E53935" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="4 4" stroke="var(--line)" vertical={false} />
                      <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} minTickGap={18} />
                      <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(value) => `₹${value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value}`} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => [formatCurrency(value), 'Revenue']} />
                      <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#E53935" strokeWidth={2.6} fill="url(#adminRevenue)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </ChartCard>

            <ChartCard eyebrow="Last 7 days" title="Daily order trends" subtitle="Placed, delivered and cancelled orders per day.">
              {busy ? (
                <ChartSkeleton />
              ) : (
                <div style={{ width: '100%', height: 280 }}>
                  <ResponsiveContainer>
                    <BarChart data={dailyOrders} margin={{ top: 6, right: 4, left: -22, bottom: 0 }} barGap={2}>
                      <CartesianGrid strokeDasharray="4 4" stroke="var(--line)" vertical={false} />
                      <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'var(--surface-2)' }} />
                      <Legend wrapperStyle={{ fontSize: 11, color: 'var(--muted)' }} iconType="circle" iconSize={8} />
                      <Bar dataKey="orders" name="Placed" fill="#172033" radius={[5, 5, 0, 0]} maxBarSize={12} />
                      <Bar dataKey="delivered" name="Delivered" fill="#16A34A" radius={[5, 5, 0, 0]} maxBarSize={12} />
                      <Bar dataKey="cancelled" name="Cancelled" fill="#EF4444" radius={[5, 5, 0, 0]} maxBarSize={12} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </ChartCard>
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-2">
            <ChartCard eyebrow="Current load" title="Rider utilization" subtitle="Top 8 riders by active capacity usage right now.">
              {busy ? (
                <ChartSkeleton />
              ) : riderUtilization.length === 0 ? (
                <EmptyState icon={Bike} title="No riders registered" description="Rider utilization appears when riders exist on the platform." className="py-8" />
              ) : (
                <div style={{ width: '100%', height: Math.max(260, riderUtilization.length * 38) }}>
                  <ResponsiveContainer>
                    <BarChart data={riderUtilization} layout="vertical" margin={{ top: 0, right: 30, left: 6, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="4 4" stroke="var(--line)" horizontal={false} />
                      <XAxis type="number" domain={[0, 100]} tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(value) => `${value}%`} />
                      <YAxis type="category" dataKey="name" width={116} tick={{ fill: 'var(--text)', fontSize: 11 }} tickLine={false} axisLine={false} />
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        cursor={{ fill: 'var(--surface-2)' }}
                        formatter={(value, _name, props) => [`${value}% (${props.payload.activeOrders}/${props.payload.capacity} active)`, 'Utilization']}
                      />
                      <Bar dataKey="utilizationPercent" name="Utilization" radius={[0, 7, 7, 0]} barSize={16}>
                        {riderUtilization.map((rider) => (
                          <Cell
                            key={rider.id}
                            fill={rider.effectiveStatus === 'offline' ? '#94A3B8' : rider.utilizationPercent >= 80 ? '#E53935' : rider.utilizationPercent > 0 ? '#F59E0B' : '#16A34A'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
              {!busy && riderUtilization.length > 0 && (
                <p className="mt-3 text-[11px] leading-5 text-muted">
                  Grey = offline or stale rider; green = online with no active load; amber = partly loaded; red = 80%+ of capacity in use.
                </p>
              )}
            </ChartCard>

            <ChartCard eyebrow="Last 14 days" title="Average delivery time" subtitle="Average minutes from order placement to delivery, by delivery date.">
              {busy ? (
                <ChartSkeleton />
              ) : (
                <div style={{ width: '100%', height: 280 }}>
                  <ResponsiveContainer>
                    <LineChart data={averageDeliveryTime} margin={{ top: 6, right: 10, left: -14, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="4 4" stroke="var(--line)" vertical={false} />
                      <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} minTickGap={18} />
                      <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={(value) => `${value}m`} />
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        formatter={(value, _name, props) => [`${value ? `${value} min` : 'No delivered orders'}`, `Avg delivery time (${props.payload.orders} orders)`]}
                      />
                      <Line type="monotone" dataKey="avgMinutes" name="Avg delivery time" stroke="#7C3AED" strokeWidth={2.6} dot={{ r: 3, fill: '#7C3AED', strokeWidth: 0 }} connectNulls />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
              {!busy && (
                <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-5 text-muted">
                  <Timer size={13} className="mt-0.5 shrink-0 text-tomato-500" />
                  Days with no delivered orders show 0. Delivery time is measured from createdAt to deliveredAt across all delivered orders.
                </p>
              )}
            </ChartCard>
          </div>

          <p className="mt-5 text-[11px] text-muted">Last generated {analytics?.generatedAt ? formatDateTime(analytics.generatedAt, { year: true }) : '—'}.</p>
        </>
      )}
    </div>
  )
}
