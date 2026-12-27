import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Bike,
  CheckCircle2,
  Clock3,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Settings2,
  TrendingUp,
  WifiOff,
  X,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import StatusBadge from '../../components/StatusBadge'
import Pagination from '../../components/Pagination'
import Modal from '../../components/Modal'
import { EmptyState, ErrorState, Spinner, TableSkeleton } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import adminService from '../../services/adminService'
import { formatDateTime, shortId, timeAgo } from '../../utils/format'

const LIMIT = 10
const STATUS_TABS = [
  { value: 'all', label: 'All riders' },
  { value: 'available', label: 'Available' },
  { value: 'busy', label: 'Busy' },
  { value: 'offline', label: 'Offline' },
]

export default function ManageRiders() {
  const toast = useToast()
  const [status, setStatus] = useState('all')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [riders, setRiders] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const [target, setTarget] = useState(null)
  const [form, setForm] = useState({ capacity: '3', availability: 'offline', isActive: true })
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { page, limit: LIMIT }
      if (status !== 'all') params.status = status
      if (search) params.search = search
      const [list, analytics] = await Promise.all([adminService.riders(params), adminService.analytics().catch(() => null)])
      setRiders(list.riders || [])
      const pagination = list.pagination || {}
      setTotal(pagination.total ?? list.total ?? 0)
      setPages(pagination.pages ?? Math.max(1, Math.ceil((pagination.total ?? list.total ?? 0) / LIMIT)))
      if (analytics?.cards) setSummary(analytics.cards)
    } catch (err) {
      setError(err.message || 'Could not load riders.')
    } finally {
      setLoading(false)
    }
  }, [page, status, search, reloadKey])

  useEffect(() => {
    void load()
  }, [load])

  const hasFilters = Boolean(status !== 'all' || search)

  const clearFilters = () => {
    setStatus('all')
    setSearch('')
    setSearchInput('')
    setPage(1)
  }

  const selectStatus = (value) => {
    setStatus(value)
    setPage(1)
  }

  const submitSearch = (event) => {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  const openManage = (rider) => {
    setTarget(rider)
    setForm({
      capacity: String(rider.capacity ?? 1),
      availability: rider.availability === 'online' ? 'online' : 'offline',
      isActive: rider.isActive !== false,
    })
    setFieldErrors({})
    setFormError('')
  }

  const closeManage = () => {
    if (saving) return
    setTarget(null)
    setFieldErrors({})
    setFormError('')
  }

  const validate = () => {
    const errors = {}
    const capacity = Number(form.capacity)
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 20) errors.capacity = 'Capacity must be a whole number between 1 and 20.'
    else if (target && capacity < (target.activeOrders || 0)) errors.capacity = `Capacity cannot be lower than the rider's ${target.activeOrders} active order(s).`
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  const save = async (event) => {
    event.preventDefault()
    setFormError('')
    if (!target || !validate()) return
    setSaving(true)
    try {
      await adminService.updateRider(target.id, {
        capacity: Number(form.capacity),
        availability: form.availability,
        isActive: Boolean(form.isActive),
      })
      toast.success(`${target.name}'s rider settings updated.`)
      setTarget(null)
      setReloadKey((value) => value + 1)
    } catch (err) {
      setFormError(err.message || 'Could not update this rider.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Admin · Riders"
        title="Rider management"
        subtitle="Monitor rider availability, live locations, capacity and account status. Capacity is always enforced by the server during offer acceptance."
        actions={
          <button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={loading} className="btn btn-secondary">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Total riders" value={summary?.totalRiders ?? '—'} icon={Bike} accent="navy" hint="Registered rider accounts" />
        <StatCard title="Available riders" value={summary?.availableRiders ?? '—'} icon={CheckCircle2} accent="green" hint="Online, fresh ping, free capacity" />
        <StatCard title="Busy riders" value={summary?.busyRiders ?? '—'} icon={TrendingUp} accent="amber" hint="Online with active deliveries" />
        <StatCard title="Offline riders" value={summary?.offlineRiders ?? '—'} icon={WifiOff} accent="slate" hint="Offline or silent for 60s+" />
      </div>

      <div className="card mt-5 p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => selectStatus(tab.value)}
                className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                  status === tab.value
                    ? 'border-tomato-500 bg-tomato-500 text-white shadow-glow'
                    : 'border-line bg-[var(--surface)] text-muted hover:border-tomato-300 hover:text-main'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <form onSubmit={submitSearch} className="relative w-full xl:w-80">
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search rider name, email or phone…"
              className="input pl-9 pr-20"
              aria-label="Search riders"
            />
            <button type="submit" className="btn btn-secondary btn-sm absolute right-1.5 top-1/2 -translate-y-1/2">
              Search
            </button>
          </form>
        </div>
        {hasFilters && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-muted">
            <span>Filters:</span>
            {status !== 'all' && (
              <button type="button" onClick={() => selectStatus('all')} className="chip">
                {STATUS_TABS.find((tab) => tab.value === status)?.label} <X size={12} />
              </button>
            )}
            {search && (
              <button type="button" onClick={() => { setSearch(''); setSearchInput(''); setPage(1) }} className="chip">
                “{search}” <X size={12} />
              </button>
            )}
            <button type="button" onClick={clearFilters} className="ml-auto font-bold text-tomato-500 hover:underline">
              Clear all
            </button>
          </div>
        )}
      </div>

      <div className="mt-5">
        {error ? (
          <ErrorState title="Riders could not be loaded" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
        ) : loading ? (
          <TableSkeleton rows={6} cols={7} />
        ) : riders.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={Bike}
              title={hasFilters ? 'No riders match these filters' : 'No riders registered yet'}
              description={hasFilters ? 'Try a different availability state or clear the search.' : 'Rider accounts appear here after registration.'}
              action={
                hasFilters ? (
                  <button type="button" onClick={clearFilters} className="btn btn-secondary">
                    Clear filters
                  </button>
                ) : null
              }
            />
          </div>
        ) : (
          <>
            <div className="mb-3 text-xs text-muted">
              <strong className="text-main">{total}</strong> rider{total === 1 ? '' : 's'} · {STATUS_TABS.find((tab) => tab.value === status)?.label}
            </div>
            <div className="table-shell">
              <div className="scroll-thin overflow-x-auto">
                <table className="table-base min-w-[980px]">
                  <thead>
                    <tr>
                      <th>Rider</th>
                      <th>Status</th>
                      <th>Current location</th>
                      <th>Capacity load</th>
                      <th>Deliveries</th>
                      <th>Account</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {riders.map((rider) => {
                      const loadPercent = rider.capacity ? Math.min(100, Math.round((rider.activeOrders / rider.capacity) * 100)) : 0
                      const location = rider.location || rider.currentLocation
                      return (
                        <tr key={rider.id}>
                          <td>
                            <div className="flex items-center gap-3">
                              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-navy-900 font-display text-xs font-bold text-white dark:bg-tomato-500">
                                {(rider.name || 'R').split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                <p className="max-w-[160px] truncate text-xs font-bold text-main">{rider.name || 'Rider'}</p>
                                <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted"><Mail size={11} /> {rider.email || '—'}</p>
                                <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted"><Phone size={11} /> {rider.phone || '—'}</p>
                                <p className="mt-0.5 font-mono text-[10px] text-muted">#{shortId(rider.id, 8)} · {rider.vehicle || 'Bike'}</p>
                              </div>
                            </div>
                          </td>
                          <td>
                            <StatusBadge
                              status={rider.effectiveStatus}
                              label={rider.effectiveStatus === 'available' ? 'Available' : rider.effectiveStatus === 'busy' ? 'Busy' : 'Offline'}
                              size="xs"
                            />
                            <p className="mt-1 text-[10px] text-muted">
                              Raw: {rider.availability}{rider.isStale ? ' · stale location' : ''}
                            </p>
                          </td>
                          <td>
                            {location && Number.isFinite(location.lat) && Number.isFinite(location.lng) ? (
                              <span className="block font-mono text-[11px] font-semibold text-main">
                                {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
                              </span>
                            ) : (
                              <span className="text-[11px] text-muted">No location yet</span>
                            )}
                            <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-muted">
                              <MapPin size={10} /> {rider.lastLocationUpdate ? `pinged ${timeAgo(rider.lastLocationUpdate)}` : 'never pinged'}
                            </span>
                            {rider.lastLocationUpdate && <span className="mt-0.5 block text-[10px] text-muted">{formatDateTime(rider.lastLocationUpdate)}</span>}
                          </td>
                          <td>
                            <div className="w-32">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-bold text-main">{rider.activeOrders} / {rider.capacity}</span>
                                <span className="text-muted">{loadPercent}%</span>
                              </div>
                              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
                                <div className={`h-full rounded-full ${loadPercent >= 100 ? 'bg-amber-500' : 'bg-tomato-500'}`} style={{ width: `${loadPercent}%` }} />
                              </div>
                              <p className="mt-1 text-[10px] text-muted">{rider.availableCapacity ?? 0} slot(s) free</p>
                            </div>
                          </td>
                          <td className="whitespace-nowrap text-xs font-semibold text-main">{rider.totalDeliveries ?? 0}</td>
                          <td>
                            <StatusBadge status={rider.isActive ? 'available' : 'offline'} label={rider.isActive ? 'Active' : 'Deactivated'} size="xs" dot={false} />
                          </td>
                          <td className="text-right">
                            <button type="button" onClick={() => openManage(rider)} className="btn btn-secondary btn-sm">
                              <Settings2 size={13} /> Manage
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <Pagination page={page} pages={pages} total={total} limit={LIMIT} onPageChange={setPage} />
          </>
        )}
      </div>

      <div className="mt-5 flex items-start gap-2 rounded-2xl border border-line bg-[var(--surface)] px-4 py-3.5 text-[11px] leading-5 text-muted">
        <Clock3 size={14} className="mt-0.5 shrink-0 text-tomato-500" />
        Riders are marked offline automatically after 60 seconds without a location ping. Available = online with a fresh ping and free capacity; Busy = online with at
        least one active delivery (at or below capacity).
      </div>

      {/* MANAGE RIDER MODAL */}
      <Modal
        open={Boolean(target)}
        onClose={closeManage}
        title={target ? `Manage ${target.name || 'rider'}` : 'Manage rider'}
        subtitle={target ? `Rider #${target.id}` : ''}
        size="md"
        footer={
          <>
            <button type="button" onClick={closeManage} disabled={saving} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form="rider-manage-form" disabled={saving} className="btn btn-primary">
              {saving ? <Spinner size={15} /> : <Settings2 size={15} />} {saving ? 'Saving…' : 'Save rider settings'}
            </button>
          </>
        }
      >
        {target && (
          <form id="rider-manage-form" onSubmit={save} noValidate className="space-y-4">
            {formError && (
              <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <p className="leading-5">{formError}</p>
              </div>
            )}
            <div className="grid gap-3 rounded-2xl bg-[var(--surface-2)] p-4 text-xs sm:grid-cols-2">
              <p><span className="text-muted">Email:</span> <strong className="break-all text-main">{target.email || '—'}</strong></p>
              <p><span className="text-muted">Phone:</span> <strong className="text-main">{target.phone || '—'}</strong></p>
              <p><span className="text-muted">Effective status:</span> <strong className="capitalize text-main">{target.effectiveStatus}</strong></p>
              <p><span className="text-muted">Active orders:</span> <strong className="text-main">{target.activeOrders} / {target.capacity}</strong></p>
              <p><span className="text-muted">Last location ping:</span> <strong className="text-main">{target.lastLocationUpdate ? timeAgo(target.lastLocationUpdate) : 'never'}</strong></p>
              <p><span className="text-muted">Total deliveries:</span> <strong className="text-main">{target.totalDeliveries ?? 0}</strong></p>
            </div>

            <div>
              <label htmlFor="rider-capacity" className="label">Delivery capacity (max active orders)</label>
              <input
                id="rider-capacity"
                type="number"
                min="1"
                max="20"
                step="1"
                value={form.capacity}
                onChange={(event) => {
                  setForm((current) => ({ ...current, capacity: event.target.value }))
                  if (fieldErrors.capacity) setFieldErrors((current) => ({ ...current, capacity: undefined }))
                }}
                className={`input ${fieldErrors.capacity ? 'input-error' : ''}`}
                aria-invalid={Boolean(fieldErrors.capacity)}
              />
              {fieldErrors.capacity ? (
                <p className="form-error">{fieldErrors.capacity}</p>
              ) : (
                <p className="mt-1.5 text-[11px] text-muted">The server rejects capacity below the rider’s current active orders ({target.activeOrders}).</p>
              )}
            </div>

            <div>
              <label htmlFor="rider-availability" className="label">Availability flag</label>
              <select
                id="rider-availability"
                value={form.availability}
                onChange={(event) => setForm((current) => ({ ...current, availability: event.target.value }))}
                className="input"
              >
                <option value="offline">Offline</option>
                <option value="online">Online</option>
              </select>
              <p className="mt-1.5 text-[11px] leading-5 text-muted">
                Dispatch only selects riders whose flag is online, whose last ping is within 60 seconds and who have free capacity. Setting the flag online does not
                create a location ping; the rider’s app still needs to share its location.
              </p>
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-line bg-[var(--surface-2)] px-4 py-3.5">
              <span>
                <span className="block text-sm font-bold text-main">Rider account active</span>
                <span className="mt-0.5 block text-[11px] leading-5 text-muted">Deactivated riders cannot log in, accept offers or update deliveries.</span>
              </span>
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(event) => setForm((current) => ({ ...current, isActive: event.target.checked }))}
                className="h-5 w-5 shrink-0 accent-tomato-500"
              />
            </label>
          </form>
        )}
      </Modal>
    </div>
  )
}
