import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, Bike, Clock3, MapPin, RefreshCw, Search, Star, Store, Utensils, X } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import Pagination from '../../components/Pagination'
import { EmptyState, ErrorState, Skeleton } from '../../components/Loading'
import orderService from '../../services/orderService'
import { formatCurrency } from '../../utils/format'

const SORTS = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'newest', label: 'Newest first' },
  { value: 'delivery_fee', label: 'Lowest delivery fee' },
]
const LIMIT = 9

export default function Restaurants() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [searchInput, setSearchInput] = useState(searchParams.get('search') || '')
  const [search, setSearch] = useState(searchParams.get('search') || '')
  const [cuisine, setCuisine] = useState(searchParams.get('cuisine') || '')
  const [openOnly, setOpenOnly] = useState(searchParams.get('open') === '1')
  const [sort, setSort] = useState(searchParams.get('sort') || 'recommended')
  const [page, setPage] = useState(Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1))
  const [restaurants, setRestaurants] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { page, limit: LIMIT }
      if (search) params.search = search
      if (cuisine) params.cuisine = cuisine
      if (openOnly) params.available = 'true'
      if (sort !== 'recommended') params.sort = sort
      const data = await orderService.restaurants(params)
      setRestaurants(data.restaurants || [])
      const pagination = data.pagination || {}
      setTotal(pagination.total ?? data.total ?? 0)
      setPages(pagination.pages ?? Math.max(1, Math.ceil((pagination.total ?? data.total ?? 0) / LIMIT)))
    } catch (err) {
      setError(err.message || 'Could not load restaurants.')
    } finally {
      setLoading(false)
    }
  }, [page, search, cuisine, openOnly, sort, reloadKey])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const next = {}
    if (search) next.search = search
    if (cuisine) next.cuisine = cuisine
    if (openOnly) next.open = '1'
    if (sort !== 'recommended') next.sort = sort
    if (page > 1) next.page = String(page)
    setSearchParams(next, { replace: true })
  }, [search, cuisine, openOnly, sort, page, setSearchParams])

  const submitSearch = (event) => {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  const clearFilters = () => {
    setSearchInput('')
    setSearch('')
    setCuisine('')
    setOpenOnly(false)
    setSort('recommended')
    setPage(1)
  }

  const hasFilters = Boolean(search || cuisine || openOnly || sort !== 'recommended')
  const updateFilter = (setter) => (event) => {
    setter(event.target.value)
    setPage(1)
  }

  return (
    <div>
      <PageHeader
        eyebrow="Customer · Browse"
        title="Restaurants near you"
        subtitle="Explore real kitchens on Tomato. Filter by cuisine, search menus and pick something delicious."
        actions={
          <button type="button" onClick={() => setReloadKey((value) => value + 1)} className="btn btn-secondary" disabled={loading}>
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      <div className="card mb-5 p-4">
        <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr_1fr_auto]">
          <form onSubmit={submitSearch} className="relative">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search restaurants, cuisines or dishes…"
              className="input pl-10 pr-24"
              aria-label="Search restaurants"
            />
            <button type="submit" className="btn btn-primary btn-sm absolute right-1.5 top-1/2 -translate-y-1/2">
              Search
            </button>
          </form>
          <select value={cuisine} onChange={updateFilter(setCuisine)} className="input" aria-label="Filter by cuisine">
            <option value="">All cuisines</option>
            <option value="South Indian">South Indian</option>
            <option value="Indian">Indian</option>
            <option value="Biryani">Biryani</option>
            <option value="Italian">Italian</option>
            <option value="Pizza">Pizza</option>
            <option value="Burgers">Burgers</option>
            <option value="Chinese">Chinese</option>
            <option value="Cafe">Cafe</option>
            <option value="Desserts">Desserts</option>
            <option value="Multi-cuisine">Multi-cuisine</option>
          </select>
          <select value={sort} onChange={updateFilter(setSort)} className="input" aria-label="Sort restaurants">
            {SORTS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-[var(--surface-2)] px-3.5 py-2.5 text-sm font-semibold text-main">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(event) => {
                setOpenOnly(event.target.checked)
                setPage(1)
              }}
              className="h-4 w-4 accent-tomato-500"
            />
            Open now
          </label>
        </div>
        {hasFilters && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-muted">
            <span>Active filters:</span>
            {search && (
              <button type="button" onClick={() => { setSearch(''); setSearchInput(''); setPage(1) }} className="chip">
                “{search}” <X size={12} />
              </button>
            )}
            {cuisine && (
              <button type="button" onClick={() => { setCuisine(''); setPage(1) }} className="chip">
                {cuisine} <X size={12} />
              </button>
            )}
            {openOnly && (
              <button type="button" onClick={() => { setOpenOnly(false); setPage(1) }} className="chip">
                Open now <X size={12} />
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
              <Skeleton className="h-44 w-full rounded-none" />
              <div className="space-y-3 p-5">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-9 w-full rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Store}
            title="No restaurants match your filters"
            description="Try a different cuisine, clear the search, or include closed kitchens."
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
          <div className="mb-4 flex items-center justify-between gap-3 text-xs text-muted">
            <p>
              Showing <strong className="text-main">{restaurants.length}</strong> of <strong className="text-main">{total}</strong> restaurant
              {total === 1 ? '' : 's'}
            </p>
            <p className="hidden items-center gap-1.5 sm:inline-flex">
              <MapPin size={13} className="text-tomato-500" /> Coimbatore
            </p>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {restaurants.map((restaurant) => (
              <article key={restaurant.id} className="card card-hover group flex flex-col overflow-hidden">
                <Link to={`/customer/restaurants/${restaurant.id}`} className="relative block h-44 overflow-hidden bg-[var(--surface-2)]">
                  {restaurant.image ? (
                    <img
                      src={restaurant.image}
                      alt={restaurant.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="grid h-full w-full place-items-center bg-gradient-to-br from-tomato-500/15 via-amber-400/10 to-transparent text-tomato-500">
                      <Store size={42} strokeWidth={1.4} />
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-navy-950/70 to-transparent" />
                  <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-navy-900 shadow-sm">
                    <Star size={12} className="fill-amber-400 text-amber-400" />
                    {Number(restaurant.rating || 0) > 0 ? Number(restaurant.rating).toFixed(1) : 'New'}
                    {restaurant.ratingCount > 0 && <span className="font-medium text-slate-500">({restaurant.ratingCount})</span>}
                  </span>
                  <span className="absolute right-3 top-3">
                    <StatusBadge status={restaurant.isAvailable ? 'Open' : 'Closed'} size="xs" />
                  </span>
                  <p className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-white/90">
                    <Utensils size={12} /> {restaurant.cuisine}
                  </p>
                </Link>
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-display text-lg font-bold leading-snug text-main">{restaurant.name}</h2>
                    <span className="shrink-0 rounded-lg bg-[var(--surface-2)] px-2 py-1 text-[11px] font-bold text-main">
                      {(restaurant.menu || []).filter((item) => item.isAvailable !== false).length} items
                    </span>
                  </div>
                  <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-5 text-muted">
                    <MapPin size={13} className="mt-0.5 shrink-0" /> {restaurant.address}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock3 size={13} /> {restaurant.prepTimeMinutes || 15} min prep
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Bike size={13} /> {Number(restaurant.deliveryFee || 0) === 0 ? 'Free delivery' : `${formatCurrency(restaurant.deliveryFee)} delivery`}
                    </span>
                  </div>
                  <div className="mt-4 border-t border-line pt-4">
                    {restaurant.isAvailable ? (
                      <Link to={`/customer/restaurants/${restaurant.id}`} className="btn btn-primary w-full">
                        View menu <ArrowRight size={15} />
                      </Link>
                    ) : (
                      <div className="flex gap-2">
                        <Link to={`/customer/restaurants/${restaurant.id}`} className="btn btn-secondary flex-1">
                          View menu
                        </Link>
                        <span className="btn cursor-not-allowed border border-line bg-[var(--surface-2)] text-muted">Closed</span>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
          <Pagination page={page} pages={pages} total={total} limit={LIMIT} onPageChange={setPage} />
        </>
      )}
    </div>
  )
}
