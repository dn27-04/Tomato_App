import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  IndianRupee,
  ListOrdered,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Settings2,
  Star,
  Store,
  Utensils,
  X,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import Pagination from '../../components/Pagination'
import Modal from '../../components/Modal'
import { EmptyState, ErrorState, Skeleton, Spinner } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import adminService from '../../services/adminService'
import { formatCurrency, shortId } from '../../utils/format'

const LIMIT = 9
const AVAILABILITY_TABS = [
  { value: 'all', label: 'All restaurants', param: undefined },
  { value: 'open', label: 'Open kitchens', param: 'true' },
  { value: 'closed', label: 'Closed kitchens', param: 'false' },
]

export default function ManageRestaurants() {
  const toast = useToast()
  const [availability, setAvailability] = useState('all')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [restaurants, setRestaurants] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [target, setTarget] = useState(null)
  const [form, setForm] = useState({ isAvailable: true, ownerActive: true })
  const [modalError, setModalError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const tab = AVAILABILITY_TABS.find((entry) => entry.value === availability) || AVAILABILITY_TABS[0]
      const params = { page, limit: LIMIT }
      if (tab.param) params.available = tab.param
      if (search) params.search = search
      const data = await adminService.restaurants(params)
      setRestaurants(data.restaurants || [])
      const pagination = data.pagination || {}
      setTotal(pagination.total ?? data.total ?? 0)
      setPages(pagination.pages ?? Math.max(1, Math.ceil((pagination.total ?? data.total ?? 0) / LIMIT)))
    } catch (err) {
      setError(err.message || 'Could not load restaurants.')
    } finally {
      setLoading(false)
    }
  }, [page, availability, search, reloadKey])

  useEffect(() => {
    void load()
  }, [load])

  const hasFilters = Boolean(availability !== 'all' || search)

  const selectTab = (value) => {
    setAvailability(value)
    setPage(1)
  }

  const clearFilters = () => {
    setAvailability('all')
    setSearch('')
    setSearchInput('')
    setPage(1)
  }

  const submitSearch = (event) => {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  const openManage = (restaurant) => {
    setTarget(restaurant)
    setForm({ isAvailable: restaurant.isAvailable !== false, ownerActive: restaurant.owner?.isActive !== false })
    setModalError('')
  }

  const closeManage = () => {
    if (saving) return
    setTarget(null)
    setModalError('')
  }

  const save = async (event) => {
    event.preventDefault()
    if (!target) return
    setSaving(true)
    setModalError('')
    try {
      await adminService.updateRestaurantStatus(target.id, { isAvailable: Boolean(form.isAvailable), ownerActive: Boolean(form.ownerActive) })
      toast.success(`${target.name} updated.`)
      setTarget(null)
      setReloadKey((value) => value + 1)
    } catch (err) {
      setModalError(err.message || 'Could not update this restaurant.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Admin · Restaurants"
        title="Restaurant management"
        subtitle="Monitor kitchen accounts, order volume and revenue, and control whether a kitchen is open or its owner can sign in."
        actions={
          <button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={loading} className="btn btn-secondary">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      <div className="card mb-5 p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {AVAILABILITY_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => selectTab(tab.value)}
                className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                  availability === tab.value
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
              placeholder="Search restaurant, owner, cuisine or address…"
              className="input pl-9 pr-20"
              aria-label="Search restaurants"
            />
            <button type="submit" className="btn btn-secondary btn-sm absolute right-1.5 top-1/2 -translate-y-1/2">
              Search
            </button>
          </form>
        </div>
        {hasFilters && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-muted">
            <span>Filters:</span>
            {availability !== 'all' && (
              <button type="button" onClick={() => selectTab('all')} className="chip">
                {AVAILABILITY_TABS.find((tab) => tab.value === availability)?.label} <X size={12} />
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

      {error ? (
        <ErrorState title="Restaurants could not be loaded" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
      ) : loading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="card overflow-hidden">
              <Skeleton className="h-36 w-full rounded-none" />
              <div className="space-y-3 p-5">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-16 w-full rounded-xl" />
                <Skeleton className="h-9 w-full rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Building2}
            title={hasFilters ? 'No restaurants match these filters' : 'No restaurants yet'}
            description={hasFilters ? 'Try another availability state or clear the search.' : 'Restaurant accounts appear here after registration.'}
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
            <strong className="text-main">{total}</strong> restaurant{total === 1 ? '' : 's'} found
          </div>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {restaurants.map((restaurant) => {
              const owner = restaurant.owner
              const stats = restaurant.stats || {}
              return (
                <article key={restaurant.id} className="card card-hover flex flex-col overflow-hidden">
                  <div className="relative h-36 overflow-hidden bg-[var(--surface-2)]">
                    {restaurant.image ? (
                      <img src={restaurant.image} alt="" loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <div className="grid h-full w-full place-items-center bg-gradient-to-br from-tomato-500/15 via-amber-400/10 to-transparent text-tomato-500">
                        <Store size={38} strokeWidth={1.4} />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-navy-950/70 via-transparent to-transparent" />
                    <span className="absolute left-3 top-3">
                      <StatusBadge status={restaurant.isAvailable ? 'Open' : 'Closed'} size="xs" />
                    </span>
                    <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-navy-900 shadow-sm">
                      <Star size={12} className="fill-amber-400 text-amber-400" />
                      {Number(restaurant.rating || 0) > 0 ? Number(restaurant.rating).toFixed(1) : 'New'}
                    </span>
                    <div className="absolute inset-x-3 bottom-2.5">
                      <h2 className="truncate font-display text-base font-bold text-white">{restaurant.name}</h2>
                      <p className="truncate text-[11px] text-white/75">{restaurant.cuisine} · #{shortId(restaurant.id, 6)}</p>
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <p className="flex items-start gap-1.5 text-xs leading-5 text-muted">
                      <MapPin size={13} className="mt-0.5 shrink-0" /> {restaurant.address}
                    </p>
                    <div className="mt-3 rounded-2xl bg-[var(--surface-2)] p-3">
                      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-muted">
                        <Store size={11} /> Owner account
                      </p>
                      <p className="mt-1.5 truncate text-xs font-bold text-main">{owner?.name || 'Owner'}</p>
                      <p className="mt-0.5 truncate text-[11px] text-muted">{owner?.email || '—'}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                        {owner?.phone && <span className="inline-flex items-center gap-1"><Phone size={11} /> {owner.phone}</span>}
                        <StatusBadge status={owner?.isActive === false ? 'offline' : 'available'} label={owner?.isActive === false ? 'Owner deactivated' : 'Owner active'} size="xs" dot={false} />
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <div className="rounded-xl bg-[var(--surface-2)] px-2.5 py-2.5 text-center">
                        <p className="font-display text-base font-extrabold text-main">{stats.totalOrders ?? 0}</p>
                        <p className="mt-0.5 text-[10px] font-medium text-muted">Orders</p>
                      </div>
                      <div className="rounded-xl bg-[var(--surface-2)] px-2.5 py-2.5 text-center">
                        <p className="font-display text-base font-extrabold text-main">{stats.deliveredOrders ?? 0}</p>
                        <p className="mt-0.5 text-[10px] font-medium text-muted">Delivered</p>
                      </div>
                      <div className="rounded-xl bg-[var(--surface-2)] px-2.5 py-2.5 text-center">
                        <p className="truncate font-display text-base font-extrabold text-main">{formatCurrency(stats.revenue ?? 0)}</p>
                        <p className="mt-0.5 text-[10px] font-medium text-muted">Revenue</p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
                      <span className="inline-flex items-center gap-1"><Utensils size={12} /> {(restaurant.menu || []).length} menu items</span>
                      <span className="inline-flex items-center gap-1"><IndianRupee size={12} /> {formatCurrency(restaurant.deliveryFee || 0)} delivery</span>
                      <span className="inline-flex items-center gap-1"><ListOrdered size={12} /> {restaurant.prepTimeMinutes || 15} min prep</span>
                    </div>

                    <div className="mt-auto pt-4">
                      <button type="button" onClick={() => openManage(restaurant)} className="btn btn-secondary w-full">
                        <Settings2 size={14} /> Manage restaurant
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
          <Pagination page={page} pages={pages} total={total} limit={LIMIT} onPageChange={setPage} />
        </>
      )}

      {/* MANAGE RESTAURANT MODAL */}
      <Modal
        open={Boolean(target)}
        onClose={closeManage}
        title={target ? `Manage ${target.name}` : 'Manage restaurant'}
        subtitle={target ? `Restaurant #${target.id}` : ''}
        size="md"
        footer={
          <>
            <button type="button" onClick={closeManage} disabled={saving} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form="restaurant-manage-form" disabled={saving} className="btn btn-primary">
              {saving ? <Spinner size={15} /> : <Settings2 size={15} />} {saving ? 'Saving…' : 'Save changes'}
            </button>
          </>
        }
      >
        {target && (
          <form id="restaurant-manage-form" onSubmit={save} className="space-y-4">
            {modalError && (
              <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <p className="leading-5">{modalError}</p>
              </div>
            )}

            <div className="rounded-2xl bg-[var(--surface-2)] p-4 text-xs leading-5">
              <p className="font-bold text-main">{target.name}</p>
              <p className="mt-0.5 text-muted">{target.cuisine} · {target.address}</p>
              <p className="mt-2 text-muted">
                Orders: <strong className="text-main">{target.stats?.totalOrders ?? 0}</strong> · Delivered:{' '}
                <strong className="text-main">{target.stats?.deliveredOrders ?? 0}</strong> · Revenue:{' '}
                <strong className="text-main">{formatCurrency(target.stats?.revenue ?? 0)}</strong>
              </p>
              {target.owner && (
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
                  <span className="inline-flex items-center gap-1"><Mail size={12} /> {target.owner.email}</span>
                  {target.owner.phone && <span className="inline-flex items-center gap-1"><Phone size={12} /> {target.owner.phone}</span>}
                </p>
              )}
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-line bg-[var(--surface-2)] px-4 py-3.5">
              <span>
                <span className="block text-sm font-bold text-main">Kitchen open (accepting orders)</span>
                <span className="mt-0.5 block text-[11px] leading-5 text-muted">
                  When closed, customers can browse the menu but new orders are rejected with RESTAURANT_CLOSED. Existing orders continue normally.
                </span>
              </span>
              <input
                type="checkbox"
                checked={form.isAvailable}
                onChange={(event) => setForm((current) => ({ ...current, isAvailable: event.target.checked }))}
                className="h-5 w-5 shrink-0 accent-tomato-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-line bg-[var(--surface-2)] px-4 py-3.5">
              <span>
                <span className="block text-sm font-bold text-main">Owner account active</span>
                <span className="mt-0.5 block text-[11px] leading-5 text-muted">
                  Deactivating the owner blocks their login and restaurant actions. Open offers and active orders are not changed automatically.
                </span>
              </span>
              <input
                type="checkbox"
                checked={form.ownerActive}
                onChange={(event) => setForm((current) => ({ ...current, ownerActive: event.target.checked }))}
                className="h-5 w-5 shrink-0 accent-tomato-500"
              />
            </label>

            <p className="flex items-start gap-2 rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-[11px] leading-5 text-muted">
              <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-500" />
              Both changes are saved together through the admin restaurant status endpoint.
            </p>
          </form>
        )}
      </Modal>
    </div>
  )
}
