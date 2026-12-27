import { useCallback, useEffect, useState } from 'react'
import {
  Area,
  AreaChart,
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
import { BarChart3, CheckCircle2, ClipboardList, IndianRupee, PackageCheck, RefreshCw, TrendingUp } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import { CardsSkeleton, EmptyState, ErrorState, Skeleton } from '../../components/Loading'
import restaurantService from '../../services/restaurantService'
import { formatCurrency, formatNumber, titleCase } from '../../utils/format'

const STATUS_COLORS = {
  PLACED: '#0EA5E9',
  ACCEPTED: '#7C3AED',
  READY: '#F59E0B',
  PICKED_UP: '#3B82F6',
  DELIVERED: '#16A34A',
  CANCELLED: '#EF4444',
}
const STATUS_LABELS = {
  PLACED: 'Placed',
  ACCEPTED: 'Preparing',
  READY: 'Ready',
  PICKED_UP: 'Picked up',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
}
const TOOLTIP_STYLE = {
  background: 'var(--surface)',
  border: '1px solid var(--line)',
  borderRadius: 12,
  fontSize: 12,
  color: 'var(--text)',
}

export default function RestaurantAnalytics() {
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setAnalytics(await restaurantService.analytics())
    } catch (err) {
      setError(err.message || 'Could not load kitchen analytics.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const cards = analytics?.cards
  const revenueTrend = analytics?.revenueTrend || []
  const statusData = (analytics?.statusBreakdown || [])
    .filter((row) => row.count > 0)
    .map((row) => ({ name: STATUS_LABELS[row.status] || titleCase(row.status), value: row.count, status: row.status }))
  const topItems = analytics?.topItems || []

  return (
    <div>
      <PageHeader
        eyebrow="Restaurant · Analytics"
        title="Kitchen analytics"
        subtitle="Actual order, revenue and menu performance for your restaurant. Charts use only recorded Tomato data."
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
          {loading && !analytics ? (
            <CardsSkeleton />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard title="Total orders" value={cards?.totalOrders ?? 0} icon={ClipboardList} accent="navy" hint={`${cards?.cancelledOrders ?? 0} cancelled`} />
              <StatCard title="Completed orders" value={cards?.completedOrders ?? 0} icon={CheckCircle2} accent="green" hint="Delivered to customers" />
              <StatCard title="Completion rate" value={`${cards?.completionRate ?? 0}%`} icon={TrendingUp} accent="violet" hint="Delivered out of all orders" />
              <StatCard title="Today's revenue" value={formatCurrency(cards?.todaysRevenue ?? 0)} icon={IndianRupee} accent="red" hint={`${cards?.todaysOrders ?? 0} orders placed today`} />
            </div>
          )}

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.55fr_1fr]">
            <section className="card p-5 sm:p-6">
              <div className="mb-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Last 7 days</p>
                <h2 className="mt-1 font-display text-lg font-bold text-main">Revenue trend</h2>
                <p className="mt-1 text-xs text-muted">Paid orders grouped by day (Asia/Kolkata).</p>
              </div>
              {loading && !analytics ? (
                <Skeleton className="h-[290px] w-full rounded-xl" />
              ) : (
                <div style={{ width: '100%', height: 290 }}>
                  <ResponsiveContainer>
                    <AreaChart data={revenueTrend} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                      <defs>
                        <linearGradient id="analyticsRevenue" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#E53935" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="#E53935" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="4 4" stroke="var(--line)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fill: 'var(--muted)', fontSize: 11 }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fill: 'var(--muted)', fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(value) => `₹${value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value}`} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => [formatCurrency(value), 'Revenue']} />
                      <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#E53935" strokeWidth={2.6} fill="url(#analyticsRevenue)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="card p-5 sm:p-6">
              <div className="mb-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">All time</p>
                <h2 className="mt-1 font-display text-lg font-bold text-main">Order status mix</h2>
              </div>
              {loading && !analytics ? (
                <Skeleton className="h-[290px] w-full rounded-xl" />
              ) : statusData.length === 0 ? (
                <EmptyState icon={BarChart3} title="No orders to chart yet" description="Status distribution appears after your first order." className="py-10" />
              ) : (
                <>
                  <div style={{ width: '100%', height: 210 }}>
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={58} outerRadius={86} paddingAngle={3} stroke="none">
                          {statusData.map((entry) => (
                            <Cell key={entry.status} fill={STATUS_COLORS[entry.status] || '#64748B'} />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value, name) => [`${value} orders`, name]} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {statusData.map((entry) => (
                      <div key={entry.status} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-2)] px-2.5 py-2 text-[11px]">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-main">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: STATUS_COLORS[entry.status] || '#64748B' }} />
                          {entry.name}
                        </span>
                        <span className="font-bold text-muted">{entry.value}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_1fr]">
            <section className="card p-5 sm:p-6">
              <div className="mb-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Quantity sold</p>
                <h2 className="mt-1 font-display text-lg font-bold text-main">Top menu items</h2>
              </div>
              {loading && !analytics ? (
                <Skeleton className="h-[280px] w-full rounded-xl" />
              ) : topItems.length === 0 ? (
                <EmptyState icon={PackageCheck} title="No item sales yet" description="Your best-selling dishes will be charted here." className="py-10" />
              ) : (
                <div style={{ width: '100%', height: Math.max(220, topItems.length * 46) }}>
                  <ResponsiveContainer>
                    <BarChart data={topItems} layout="vertical" margin={{ top: 0, right: 18, left: 8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="4 4" stroke="var(--line)" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickLine={false} axisLine={false} />
                      <YAxis type="category" dataKey="name" width={132} tick={{ fill: 'var(--text)', fontSize: 11 }} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value, name, props) => [`${value} sold · ${formatCurrency(props.payload.revenue)}`, 'Quantity']} />
                      <Bar dataKey="quantity" name="Quantity" fill="#E53935" radius={[0, 8, 8, 0]} barSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="card overflow-hidden">
              <div className="border-b border-line px-5 py-4 sm:px-6">
                <h2 className="font-display text-lg font-bold text-main">Best sellers in detail</h2>
                <p className="mt-1 text-xs text-muted">Revenue is calculated from item prices at the time of order.</p>
              </div>
              {loading && !analytics ? (
                <div className="space-y-3 p-5">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <Skeleton key={index} className="h-10 w-full" />
                  ))}
                </div>
              ) : topItems.length === 0 ? (
                <EmptyState icon={PackageCheck} title="Nothing to show yet" description="Top items appear once orders are placed." className="py-10" />
              ) : (
                <div className="scroll-thin overflow-x-auto">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Item</th>
                        <th className="text-right">Quantity</th>
                        <th className="text-right">Revenue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topItems.map((item, index) => (
                        <tr key={item.name}>
                          <td className="font-mono text-xs font-bold text-muted">{String(index + 1).padStart(2, '0')}</td>
                          <td className="font-semibold text-main">{item.name}</td>
                          <td className="text-right font-semibold text-main">{formatNumber(item.quantity)}</td>
                          <td className="text-right font-semibold text-main">{formatCurrency(item.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          {!loading && analytics && !analytics.revenueTrend?.some((day) => day.orders > 0) && (
            <p className="mt-5 rounded-2xl border border-line bg-[var(--surface)] px-4 py-3.5 text-xs leading-5 text-muted">
              No paid orders were recorded in the last 7 days, so the revenue trend is flat at zero. Charts update automatically as real orders are paid and delivered.
            </p>
          )}
        </>
      )}
    </div>
  )
}
