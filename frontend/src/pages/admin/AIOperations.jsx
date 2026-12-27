import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  Clock3,
  RefreshCw,
  Sparkles,
  Wand2,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import StatusBadge from '../../components/StatusBadge'
import { CardsSkeleton, EmptyState, ErrorState, Skeleton } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import { useTracking } from '../../hooks/useTracking'
import adminService from '../../services/adminService'
import { formatCurrency, formatDateTime, shortId, timeAgo } from '../../utils/format'

const REASONS = [
  'Restaurant preparation delay',
  'Rider unavailable',
  'Traffic delay',
  'Location issue',
  'Payment delay',
  'Other',
]
const REASON_COLORS = ['#E53935', '#F59E0B', '#3B82F6', '#8B5CF6', '#14B8A6', '#64748B']
const SHORT_REASONS = {
  'Restaurant preparation delay': 'Kitchen prep',
  'Rider unavailable': 'Rider unavailable',
  'Traffic delay': 'Traffic',
  'Location issue': 'Location',
  'Payment delay': 'Payment',
  Other: 'Other',
}
const SOURCE_LABELS = {
  gemini: 'Gemini',
  'gemini-mock': 'Gemini (test mock)',
  fallback: 'Rule-based fallback',
  'tool-fallback': 'Tool fallback',
}

function sourceTone(source) {
  if (source === 'gemini') return 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300'
  if (source === 'gemini-mock') return 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
  return 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
}

function confidencePercent(value) {
  const number = Number(value) || 0
  return Math.round(Math.min(1, Math.max(0, number)) * 100)
}

export default function AIOperations() {
  const toast = useToast()
  const { socket } = useTracking()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [running, setRunning] = useState(false)
  const [reasonFilter, setReasonFilter] = useState('all')
  const [lastRun, setLastRun] = useState(null)
  const reloadTimer = useRef(null)

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    try {
      const res = await adminService.aiOperations()
      setData(res)
      setError('')
    } catch (err) {
      if (!silent) setError(err.message || 'Could not load AI operations data.')
      else toast.error(err.message || 'Could not refresh AI operations data.')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    adminService
      .aiOperations()
      .then((res) => {
        if (active) setData(res)
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load AI operations data.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  useEffect(() => {
    if (!socket) return undefined
    const onAi = () => {
      window.clearTimeout(reloadTimer.current)
      reloadTimer.current = window.setTimeout(() => load({ silent: true }), 500)
    }
    socket.on('ai:update', onAi)
    return () => {
      socket.off('ai:update', onAi)
      window.clearTimeout(reloadTimer.current)
    }
  }, [socket, load])

  const runClassification = async () => {
    if (running) return
    setRunning(true)
    try {
      const res = await adminService.classifyDelays()
      setLastRun({ at: new Date(), message: res.message || '', processed: res.processed ?? 0, source: res.source })
      if ((res.processed ?? 0) > 0) toast.success(res.message || `Classified ${res.processed} delayed order(s).`)
      else toast.info('No delayed orders were found to classify right now.')
      setReloadKey((value) => value + 1)
    } catch (err) {
      toast.error(err.message || 'Delay classification could not run.')
    } finally {
      setRunning(false)
    }
  }

  const classifications = data?.classifications || []
  const summary = data?.summary || { total: 0, byReason: {} }
  const byReason = summary.byReason || {}
  const history = data?.history || []
  const configured = Boolean(data?.configured)

  const reasonChart = useMemo(
    () =>
      REASONS.map((reason, index) => ({
        reason,
        label: SHORT_REASONS[reason] || reason,
        count: byReason[reason] || 0,
        fill: REASON_COLORS[index % REASON_COLORS.length],
      })),
    [byReason],
  )
  const historyChart = useMemo(
    () => history.map((day) => ({ label: day.label, date: day.date, total: day.total || 0 })),
    [history],
  )
  const topReason = reasonChart.reduce((best, entry) => (entry.count > (best?.count || 0) ? entry : best), null)
  const geminiCount = classifications.filter((item) => item.source === 'gemini' || item.source === 'gemini-mock').length
  const fallbackCount = classifications.length - geminiCount
  const filteredClassifications = reasonFilter === 'all' ? classifications : classifications.filter((item) => item.reason === reasonFilter)

  return (
    <div>
      <PageHeader
        eyebrow="Admin · AI operations"
        title="AI operations &amp; delay insights"
        subtitle="Gemini classifies late orders into six operational delay reasons using only timestamps, dispatch attempts, offer outcomes, payment state and location freshness."
        actions={
          <>
            <button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={loading} className="btn btn-secondary">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <button type="button" onClick={runClassification} disabled={running || loading} className="btn btn-primary">
              {running ? <RefreshCw size={15} className="animate-spin" /> : <Wand2 size={16} />}
              {running ? 'Classifying…' : 'Run delay classification'}
            </button>
          </>
        }
      />

      {error && !data ? (
        <ErrorState title="AI operations unavailable" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
      ) : loading && !data ? (
        <div className="space-y-5">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <CardsSkeleton count={4} />
          <div className="grid gap-5 xl:grid-cols-2">
            <Skeleton className="h-80 w-full rounded-2xl" />
            <Skeleton className="h-80 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      ) : (
        <>
          {/* STATUS BANNER */}
          <div
            className={`card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between ${
              configured
                ? 'border-emerald-200/70 bg-emerald-50/60 dark:border-emerald-500/20 dark:bg-emerald-500/[0.06]'
                : 'border-amber-200/70 bg-amber-50/70 dark:border-amber-500/25 dark:bg-amber-500/[0.07]'
            }`}
          >
            <div className="flex items-start gap-3.5">
              <span
                className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-white ${
                  configured ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              >
                {configured ? <CheckCircle2 size={21} /> : <AlertTriangle size={21} />}
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-display text-base font-bold text-main">
                    {configured ? 'Gemini is configured on the server' : 'Gemini API key is not configured on the server'}
                  </p>
                  <StatusBadge
                    status={configured ? 'available' : 'pending'}
                    label={configured ? 'Configured' : 'Fallback mode'}
                    size="xs"
                  />
                </div>
                <p className="mt-1.5 max-w-3xl text-xs leading-5 text-muted">
                  {configured ? (
                    <>
                      Provider <strong className="text-main">Gemini</strong> · model <strong className="text-main">{data?.model || 'gemini'}</strong>. Delay
                      classifications are requested from Gemini with structured JSON output; if a Gemini call fails, the server falls back to deterministic rules and
                      labels each result with its real source.
                    </>
                  ) : (
                    <>
                      Live Gemini calls are disabled until <code className="rounded bg-black/5 px-1 font-mono dark:bg-white/10">GEMINI_API_KEY</code> is set in the
                      backend environment. Classification and support answers currently use the deterministic rule-based fallback grounded in order, dispatch, offer
                      and payment data. Results are labelled <strong className="text-main">rule-based fallback</strong> — they are not Gemini output.
                    </>
                  )}
                </p>
                <p className="mt-1.5 text-[11px] text-muted">
                  Provider: Gemini only · Model: <span className="font-mono">{data?.model || '—'}</span>
                  {lastRun && (
                    <>
                      {' '}· Last run in this session: <strong className="text-main">{formatDateTime(lastRun.at)}</strong> ({lastRun.processed} processed, source{' '}
                      {SOURCE_LABELS[lastRun.source] || lastRun.source})
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 text-[11px] text-muted">
              <Clock3 size={13} /> Analysis covers late active orders and orders delivered late in the last 24 hours.
            </div>
          </div>

          {/* SUMMARY CARDS */}
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard title="Classifications stored" value={summary.total ?? classifications.length} icon={BrainCircuit} accent="navy" hint="Upserted per order (latest run wins)" />
            <StatCard
              title="Top delay reason"
              value={topReason && topReason.count > 0 ? (SHORT_REASONS[topReason.reason] || topReason.reason) : 'None yet'}
              icon={BarChart3}
              accent="red"
              hint={topReason && topReason.count > 0 ? `${topReason.count} order(s) · ${topReason.reason}` : 'Run a classification to populate'}
            />
            <StatCard title="Gemini-classified" value={geminiCount} icon={Sparkles} accent="violet" hint={configured ? 'Source labelled gemini' : 'No Gemini key — expect 0'} />
            <StatCard title="Fallback-classified" value={fallbackCount} icon={AlertTriangle} accent="amber" hint="Deterministic rules over operational data" />
          </div>

          {/* CHARTS */}
          <div className="mt-5 grid gap-5 xl:grid-cols-2">
            <section className="card p-5">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Reason mix</p>
                  <h2 className="mt-1 font-display text-lg font-bold text-main">Delay reasons across stored classifications</h2>
                </div>
                <span className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-[11px] font-bold text-main">{classifications.length} total</span>
              </div>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={reasonChart} layout="vertical" margin={{ top: 4, right: 18, left: 8, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--muted)' }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="label" width={112} tick={{ fontSize: 11, fill: 'var(--muted)' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={{ fill: 'var(--surface-2)' }}
                      contentStyle={{ borderRadius: 14, border: '1px solid var(--line)', background: 'var(--surface)', fontSize: 12 }}
                      formatter={(value, _name, entry) => [`${value} order(s)`, entry?.payload?.reason || 'Reason']}
                    />
                    <Bar dataKey="count" radius={[0, 8, 8, 0]} barSize={20}>
                      {reasonChart.map((entry) => (
                        <Cell key={entry.reason} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-2 text-[11px] leading-5 text-muted">
                Allowed labels: {REASONS.join(' · ')}. Any other label from Gemini is replaced by the rule-based reason for that order.
              </p>
            </section>

            <section className="card p-5">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Seven-day trend</p>
                  <h2 className="mt-1 font-display text-lg font-bold text-main">Classifications recorded per day</h2>
                </div>
                <span className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-[11px] font-bold text-main">
                  {historyChart.reduce((sum, day) => sum + day.total, 0)} in 7 days
                </span>
              </div>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={historyChart} margin={{ top: 8, right: 8, left: -18, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--muted)' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={{ fill: 'var(--surface-2)' }}
                      contentStyle={{ borderRadius: 14, border: '1px solid var(--line)', background: 'var(--surface)', fontSize: 12 }}
                      formatter={(value) => [`${value} classification(s)`, 'Stored']}
                    />
                    <Bar dataKey="total" fill="#E53935" radius={[8, 8, 0, 0]} barSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-2 text-[11px] leading-5 text-muted">
                History counts when each classification row was last written, grouped by day. Re-running classification moves the row to the current day.
              </p>
            </section>
          </div>

          {/* CLASSIFICATION TABLE */}
          <section className="card mt-5 overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-line px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Results</p>
                <h2 className="mt-1 font-display text-lg font-bold text-main">Delay classification history</h2>
                <p className="mt-1 text-[11px] text-muted">
                  Each classification stores the reason, confidence, explanation, delay minutes and the actual source ({configured ? 'gemini or fallback' : 'fallback while no key is set'}).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="ai-reason-filter" className="text-[11px] font-bold text-muted">Reason</label>
                <select
                  id="ai-reason-filter"
                  value={reasonFilter}
                  onChange={(event) => setReasonFilter(event.target.value)}
                  className="input w-full min-w-[220px] py-2 text-xs sm:w-auto"
                >
                  <option value="all">All reasons ({classifications.length})</option>
                  {REASONS.map((reason) => (
                    <option key={reason} value={reason}>
                      {reason} ({byReason[reason] || 0})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {classifications.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={BrainCircuit}
                  title="No delay classifications yet"
                  description="Click “Run delay classification” to scan late active orders and orders delivered late in the last 24 hours. With no Gemini key configured, results are labelled rule-based fallback."
                  action={
                    <button type="button" onClick={runClassification} disabled={running} className="btn btn-primary">
                      {running ? <RefreshCw size={15} className="animate-spin" /> : <Wand2 size={15} />}
                      {running ? 'Classifying…' : 'Run delay classification'}
                    </button>
                  }
                />
              </div>
            ) : filteredClassifications.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={BrainCircuit}
                  title="No classifications with this reason"
                  description="Choose another reason or show all reasons."
                  action={
                    <button type="button" onClick={() => setReasonFilter('all')} className="btn btn-secondary">
                      Show all reasons
                    </button>
                  }
                />
              </div>
            ) : (
              <div className="scroll-thin overflow-x-auto">
                <table className="table-base min-w-[980px]">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Reason</th>
                      <th>Explanation</th>
                      <th>Delay</th>
                      <th>Confidence</th>
                      <th>Source</th>
                      <th>Classified</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredClassifications.map((item) => {
                      const percent = confidencePercent(item.confidence)
                      return (
                        <tr key={item.id}>
                          <td>
                            <span className="block font-mono text-xs font-bold text-tomato-600 dark:text-tomato-300">#{shortId(item.orderId)}</span>
                            <span className="mt-0.5 block max-w-[150px] truncate text-[11px] text-muted">{item.restaurantName || 'Restaurant'}</span>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <StatusBadge status={item.orderStatus} label={item.orderStatus === 'ACCEPTED' ? 'Preparing' : undefined} size="xs" dot={false} />
                              <span className="text-[10px] text-muted">{formatCurrency(item.orderTotal || 0)}</span>
                            </div>
                          </td>
                          <td>
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-bold text-main">
                              <span className="h-2 w-2 rounded-full" style={{ background: REASON_COLORS[REASONS.indexOf(item.reason) % REASON_COLORS.length] }} />
                              {item.reason}
                            </span>
                          </td>
                          <td>
                            <p className="max-w-[300px] text-[11px] leading-5 text-muted">{item.explanation || 'No explanation stored.'}</p>
                          </td>
                          <td className="whitespace-nowrap">
                            {Number(item.delayMinutes) > 0 ? (
                              <>
                                <span className="block text-xs font-bold text-red-600 dark:text-red-400">+{Number(item.delayMinutes).toFixed(1)} min</span>
                                <span className="mt-0.5 block text-[10px] text-muted">past estimate</span>
                              </>
                            ) : (
                              <span className="text-[11px] text-muted">Within estimate</span>
                            )}
                          </td>
                          <td>
                            <div className="w-24">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-bold text-main">{percent}%</span>
                              </div>
                              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
                                <div
                                  className={`h-full rounded-full ${percent >= 75 ? 'bg-emerald-500' : percent >= 45 ? 'bg-amber-500' : 'bg-red-500'}`}
                                  style={{ width: `${percent}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold ${sourceTone(item.source)}`}>
                              {SOURCE_LABELS[item.source] || item.source}
                            </span>
                          </td>
                          <td className="whitespace-nowrap text-[11px] text-muted">
                            <span className="block">{formatDateTime(item.createdAt)}</span>
                            <span className="mt-0.5 block">{timeAgo(item.createdAt)}</span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-line bg-[var(--surface)] px-4 py-3.5 text-[11px] leading-5 text-muted">
            <Sparkles size={14} className="mt-0.5 shrink-0 text-tomato-500" />
            <p>
              Delay classification is advisory and never changes order status, payments, dispatch or rider assignment. Gemini receives only the operational features
              listed above — never customer phone numbers, addresses, emails or payment credentials.
            </p>
          </div>
        </>
      )}
    </div>
  )
}
