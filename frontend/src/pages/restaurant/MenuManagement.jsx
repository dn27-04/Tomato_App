import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Store,
  Trash2,
  Utensils,
  X,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import Modal from '../../components/Modal'
import Pagination from '../../components/Pagination'
import { EmptyState, ErrorState, Skeleton, Spinner } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import restaurantService from '../../services/restaurantService'
import { formatCurrency } from '../../utils/format'

const PAGE_SIZE = 8
const CATEGORY_SUGGESTIONS = ['Popular', 'Starters', 'Main Course', 'South Indian', 'Biryani', 'Pizza', 'Burgers', 'Chinese', 'Desserts', 'Beverages']
const EMPTY_FORM = { name: '', description: '', price: '', category: 'Popular', image: '', isAvailable: true }

function isValidImageUrl(value) {
  if (!value) return true
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export default function MenuManagement() {
  const toast = useToast()
  const [restaurant, setRestaurant] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [page, setPage] = useState(1)
  const [kitchenBusy, setKitchenBusy] = useState(false)
  const [toggleBusy, setToggleBusy] = useState('')

  // Add / edit modal
  const [editor, setEditor] = useState(null) // { mode: 'add' | 'edit', item }
  const [form, setForm] = useState(EMPTY_FORM)
  const [formErrors, setFormErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    restaurantService
      .me()
      .then((data) => {
        if (active) setRestaurant(data.restaurant)
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load your restaurant profile.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  const menu = useMemo(() => restaurant?.menu || [], [restaurant])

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
  }, [menu, search, category])

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pages)
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const availableCount = menu.filter((item) => item.isAvailable !== false).length
  const hiddenCount = menu.length - availableCount

  const hasFilters = Boolean(search || category !== 'All')

  const resetFilters = () => {
    setSearch('')
    setCategory('All')
    setPage(1)
  }

  const toggleKitchen = async () => {
    if (!restaurant) return
    setKitchenBusy(true)
    try {
      const data = await restaurantService.updateMe({ isAvailable: !restaurant.isAvailable })
      setRestaurant(data.restaurant)
      toast.success(data.restaurant.isAvailable ? 'Kitchen is now open.' : 'Kitchen is now closed. Customers cannot place new orders.')
    } catch (err) {
      toast.error(err.message || 'Could not update kitchen availability.')
    } finally {
      setKitchenBusy(false)
    }
  }

  const openAdd = () => {
    setForm(EMPTY_FORM)
    setFormErrors({})
    setFormError('')
    setEditor({ mode: 'add', item: null })
  }

  const openEdit = (item) => {
    setForm({
      name: item.name || '',
      description: item.description || '',
      price: String(item.price ?? ''),
      category: item.category || 'Popular',
      image: item.image || '',
      isAvailable: item.isAvailable !== false,
    })
    setFormErrors({})
    setFormError('')
    setEditor({ mode: 'edit', item })
  }

  const closeEditor = () => {
    if (saving) return
    setEditor(null)
    setFormError('')
    setFormErrors({})
  }

  const setField = (key) => (event) => {
    const value = key === 'isAvailable' ? event.target.checked : event.target.value
    setForm((current) => ({ ...current, [key]: value }))
    if (formErrors[key]) setFormErrors((current) => ({ ...current, [key]: undefined }))
  }

  const validateForm = () => {
    const next = {}
    if (form.name.trim().length < 2) next.name = 'Dish name must be at least 2 characters.'
    const price = Number(form.price)
    if (form.price === '' || !Number.isFinite(price)) next.price = 'Enter a price.'
    else if (price < 1) next.price = 'Price must be at least ₹1.'
    else if (price > 100000) next.price = 'Price looks too high.'
    if (form.category.trim().length > 40) next.category = 'Category must be 40 characters or fewer.'
    if (form.description.length > 400) next.description = 'Description must be 400 characters or fewer.'
    if (!isValidImageUrl(form.image.trim())) next.image = 'Enter a valid http(s) image URL, or leave it empty.'
    setFormErrors(next)
    return Object.keys(next).length === 0
  }

  const saveItem = async (event) => {
    event.preventDefault()
    setFormError('')
    if (!validateForm()) return
    setSaving(true)
    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      price: Number(form.price),
      category: form.category.trim() || 'Popular',
      image: form.image.trim(),
      isAvailable: Boolean(form.isAvailable),
    }
    try {
      const data =
        editor?.mode === 'edit'
          ? await restaurantService.updateMenuItem(editor.item.id, payload)
          : await restaurantService.addMenuItem(payload)
      if (data.restaurant) setRestaurant(data.restaurant)
      toast.success(editor?.mode === 'edit' ? `${payload.name} updated.` : `${payload.name} added to your menu.`)
      setEditor(null)
    } catch (err) {
      setFormError(err.message || 'Could not save this dish.')
    } finally {
      setSaving(false)
    }
  }

  const toggleItem = async (item) => {
    setToggleBusy(item.id)
    try {
      const data = await restaurantService.updateMenuItem(item.id, { isAvailable: !(item.isAvailable !== false) })
      if (data.restaurant) setRestaurant(data.restaurant)
      toast.success(`${item.name} is now ${item.isAvailable !== false ? 'hidden from customers' : 'available to order'}.`)
    } catch (err) {
      toast.error(err.message || 'Could not update item availability.')
    } finally {
      setToggleBusy('')
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError('')
    try {
      const data = await restaurantService.deleteMenuItem(deleteTarget.id)
      if (data.restaurant) setRestaurant(data.restaurant)
      toast.success(`${deleteTarget.name} removed from the menu.`)
      setDeleteTarget(null)
      if (visible.length === 1 && safePage > 1) setPage(safePage - 1)
    } catch (err) {
      setDeleteError(err.message || 'Could not remove this dish.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Restaurant · Menu"
        title="Menu management"
        subtitle="Add dishes, update prices and hide items that are out of stock. Customers only see available dishes as orderable."
        actions={
          <>
            {restaurant && (
              <button type="button" onClick={toggleKitchen} disabled={kitchenBusy} className="btn btn-secondary">
                <Store size={15} /> {kitchenBusy ? 'Saving…' : restaurant.isAvailable ? 'Close kitchen' : 'Open kitchen'}
              </button>
            )}
            <button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={loading} className="btn btn-secondary">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <button type="button" onClick={openAdd} disabled={!restaurant} className="btn btn-primary">
              <Plus size={16} /> Add dish
            </button>
          </>
        }
      />

      {error ? (
        <ErrorState title="Menu unavailable" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
      ) : loading && !restaurant ? (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-24 rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-12 w-full rounded-2xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      ) : restaurant ? (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <StatusBadge status={restaurant.isAvailable ? 'Open' : 'Closed'} />
            <span className="text-xs text-muted">
              {restaurant.isAvailable
                ? 'Customers can order from your menu right now.'
                : 'Your kitchen is closed. Menu items are visible but cannot be ordered.'}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Total dishes', value: menu.length, icon: Utensils, tone: 'bg-navy-50 text-navy-700 dark:bg-white/10 dark:text-white' },
              { label: 'Available to order', value: availableCount, icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300' },
              { label: 'Hidden / out of stock', value: hiddenCount, icon: EyeOff, tone: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300' },
              { label: 'Categories', value: Math.max(0, categories.length - 1), icon: Store, tone: 'bg-tomato-50 text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300' },
            ].map((card) => {
              const Icon = card.icon
              return (
                <div key={card.label} className="card flex items-center gap-4 p-4">
                  <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${card.tone}`}>
                    <Icon size={19} />
                  </span>
                  <div>
                    <p className="font-display text-2xl font-extrabold leading-none text-main">{card.value}</p>
                    <p className="mt-1.5 text-xs font-medium text-muted">{card.label}</p>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="card mt-5 p-4">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {categories.map((entry) => (
                  <button
                    key={entry.name}
                    type="button"
                    onClick={() => {
                      setCategory(entry.name)
                      setPage(1)
                    }}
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
              <div className="relative w-full xl:w-72">
                <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value)
                    setPage(1)
                  }}
                  placeholder="Search dishes…"
                  className="input pl-9 pr-10"
                  aria-label="Search menu items"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('')
                      setPage(1)
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted hover:text-main"
                    aria-label="Clear search"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
            </div>
            {hasFilters && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-muted">
                <span>Showing {filtered.length} of {menu.length} dishes</span>
                <button type="button" onClick={resetFilters} className="ml-auto font-bold text-tomato-500 hover:underline">
                  Clear filters
                </button>
              </div>
            )}
          </div>

          {menu.length === 0 ? (
            <div className="card mt-5">
              <EmptyState
                icon={Utensils}
                title="Your menu is empty"
                description="Add your first dish so customers can start ordering from your kitchen."
                action={
                  <button type="button" onClick={openAdd} className="btn btn-primary">
                    <Plus size={16} /> Add your first dish
                  </button>
                }
              />
            </div>
          ) : filtered.length === 0 ? (
            <div className="card mt-5">
              <EmptyState
                icon={Search}
                title="No dishes match these filters"
                description="Try a different search or switch back to all categories."
                action={
                  <button type="button" onClick={resetFilters} className="btn btn-secondary">
                    Reset filters
                  </button>
                }
              />
            </div>
          ) : (
            <>
              {/* DESKTOP TABLE */}
              <div className="table-shell mt-5 hidden md:block">
                <div className="scroll-thin overflow-x-auto">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th>Dish</th>
                        <th>Category</th>
                        <th>Price</th>
                        <th>Availability</th>
                        <th className="text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((item) => {
                        const available = item.isAvailable !== false
                        return (
                          <tr key={item.id}>
                            <td>
                              <div className="flex items-center gap-3">
                                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-2)]">
                                  {item.image ? (
                                    <img src={item.image} alt="" className="h-full w-full object-cover" loading="lazy" />
                                  ) : (
                                    <span className="grid h-full w-full place-items-center text-tomato-500">
                                      <Utensils size={19} />
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <p className="max-w-[260px] truncate text-sm font-bold text-main">{item.name}</p>
                                  <p className="mt-0.5 max-w-[300px] truncate text-[11px] text-muted">{item.description || 'No description'}</p>
                                </div>
                              </div>
                            </td>
                            <td>
                              <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-semibold text-muted">{item.category || 'Popular'}</span>
                            </td>
                            <td className="whitespace-nowrap font-display text-sm font-extrabold text-main">{formatCurrency(item.price)}</td>
                            <td>
                              <div className="flex items-center gap-2.5">
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={available}
                                  aria-label={`Toggle availability for ${item.name}`}
                                  onClick={() => toggleItem(item)}
                                  disabled={toggleBusy === item.id}
                                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-60 ${available ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`}
                                >
                                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all duration-200 ${available ? 'left-[22px]' : 'left-0.5'}`} />
                                </button>
                                <span className={`text-[11px] font-bold ${available ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted'}`}>
                                  {toggleBusy === item.id ? 'Saving…' : available ? 'Available' : 'Hidden'}
                                </span>
                              </div>
                            </td>
                            <td>
                              <div className="flex items-center justify-end gap-1.5">
                                <button type="button" onClick={() => openEdit(item)} className="btn btn-secondary btn-sm">
                                  <Pencil size={13} /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteTarget(item)
                                    setDeleteError('')
                                  }}
                                  className="btn btn-ghost btn-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                                  aria-label={`Delete ${item.name}`}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* MOBILE CARDS */}
              <div className="mt-5 space-y-3 md:hidden">
                {visible.map((item) => {
                  const available = item.isAvailable !== false
                  return (
                    <div key={item.id} className="card flex gap-3.5 p-4">
                      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-2)]">
                        {item.image ? (
                          <img src={item.image} alt="" className="h-full w-full object-cover" loading="lazy" />
                        ) : (
                          <span className="grid h-full w-full place-items-center text-tomato-500">
                            <Utensils size={22} />
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="truncate text-sm font-bold text-main">{item.name}</h3>
                          <span className="shrink-0 font-display text-sm font-extrabold text-main">{formatCurrency(item.price)}</span>
                        </div>
                        <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-tomato-500">{item.category || 'Popular'}</p>
                        {item.description && <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-muted">{item.description}</p>}
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button type="button" onClick={() => toggleItem(item)} disabled={toggleBusy === item.id} className={`btn btn-sm ${available ? 'btn-secondary text-emerald-700 dark:text-emerald-300' : 'btn-secondary text-muted'}`}>
                            {available ? <Eye size={13} /> : <EyeOff size={13} />}
                            {toggleBusy === item.id ? 'Saving…' : available ? 'Available' : 'Hidden'}
                          </button>
                          <button type="button" onClick={() => openEdit(item)} className="btn btn-secondary btn-sm">
                            <Pencil size={13} /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTarget(item)
                              setDeleteError('')
                            }}
                            className="btn btn-ghost btn-sm text-red-600 dark:text-red-400"
                            aria-label={`Delete ${item.name}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              <Pagination page={safePage} pages={pages} total={filtered.length} limit={PAGE_SIZE} onPageChange={setPage} />
            </>
          )}
        </>
      ) : null}

      {/* ADD / EDIT MODAL */}
      <Modal
        open={Boolean(editor)}
        onClose={closeEditor}
        title={editor?.mode === 'edit' ? 'Edit dish' : 'Add a new dish'}
        subtitle={editor?.mode === 'edit' ? editor.item?.name : 'This dish appears on your public menu immediately.'}
        size="md"
        footer={
          <>
            <button type="button" onClick={closeEditor} disabled={saving} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form="menu-item-form" disabled={saving} className="btn btn-primary">
              {saving ? <Spinner size={15} /> : editor?.mode === 'edit' ? <Pencil size={14} /> : <Plus size={15} />}
              {saving ? 'Saving…' : editor?.mode === 'edit' ? 'Save changes' : 'Add dish'}
            </button>
          </>
        }
      >
        <form id="menu-item-form" onSubmit={saveItem} noValidate className="space-y-4">
          {formError && (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <p className="leading-5">{formError}</p>
            </div>
          )}
          <div>
            <label htmlFor="dish-name" className="label">Dish name</label>
            <input
              id="dish-name"
              type="text"
              value={form.name}
              onChange={setField('name')}
              maxLength={100}
              placeholder="e.g. Paneer Butter Masala"
              className={`input ${formErrors.name ? 'input-error' : ''}`}
              aria-invalid={Boolean(formErrors.name)}
            />
            {formErrors.name && <p className="form-error">{formErrors.name}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="dish-category" className="label">Category</label>
              <input
                id="dish-category"
                type="text"
                list="dish-category-suggestions"
                value={form.category}
                onChange={setField('category')}
                maxLength={40}
                placeholder="Popular"
                className={`input ${formErrors.category ? 'input-error' : ''}`}
              />
              <datalist id="dish-category-suggestions">
                {CATEGORY_SUGGESTIONS.map((value) => (
                  <option key={value} value={value} />
                ))}
              </datalist>
              {formErrors.category && <p className="form-error">{formErrors.category}</p>}
            </div>
            <div>
              <label htmlFor="dish-price" className="label">Price (₹)</label>
              <input
                id="dish-price"
                type="number"
                min="1"
                step="0.01"
                value={form.price}
                onChange={setField('price')}
                placeholder="199"
                className={`input ${formErrors.price ? 'input-error' : ''}`}
                aria-invalid={Boolean(formErrors.price)}
              />
              {formErrors.price && <p className="form-error">{formErrors.price}</p>}
            </div>
          </div>

          <div>
            <label htmlFor="dish-description" className="label">
              Description <span className="font-normal normal-case text-muted">(optional)</span>
            </label>
            <textarea
              id="dish-description"
              rows={3}
              value={form.description}
              onChange={setField('description')}
              maxLength={400}
              placeholder="What makes this dish delicious? Ingredients, portion, spice level…"
              className={`input resize-none ${formErrors.description ? 'input-error' : ''}`}
            />
            <div className="mt-1 flex items-center justify-between gap-2">
              {formErrors.description ? <p className="form-error">{formErrors.description}</p> : <span />}
              <span className="text-[10px] text-muted">{form.description.length}/400</span>
            </div>
          </div>

          <div>
            <label htmlFor="dish-image" className="label">
              Image URL <span className="font-normal normal-case text-muted">(optional)</span>
            </label>
            <div className="flex items-start gap-3">
              <div className="relative flex-1">
                <ImageIcon size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  id="dish-image"
                  type="url"
                  value={form.image}
                  onChange={setField('image')}
                  placeholder="https://images.example.com/dish.jpg"
                  className={`input pl-9 ${formErrors.image ? 'input-error' : ''}`}
                  aria-invalid={Boolean(formErrors.image)}
                />
              </div>
              <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-line bg-[var(--surface-2)]">
                {form.image && isValidImageUrl(form.image.trim()) ? (
                  <img src={form.image.trim()} alt="Dish preview" className="h-full w-full object-cover" />
                ) : (
                  <span className="grid h-full w-full place-items-center text-muted">
                    <Utensils size={17} />
                  </span>
                )}
              </div>
            </div>
            {formErrors.image ? (
              <p className="form-error">{formErrors.image}</p>
            ) : (
              <p className="mt-1.5 text-[11px] text-muted">Leave empty to use a clean placeholder instead of a photo.</p>
            )}
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-line bg-[var(--surface-2)] px-4 py-3.5">
            <span>
              <span className="block text-sm font-bold text-main">Available to order</span>
              <span className="mt-0.5 block text-[11px] leading-5 text-muted">Turn off to hide the dish as out of stock. Customers will see it as unavailable.</span>
            </span>
            <input
              type="checkbox"
              checked={form.isAvailable}
              onChange={setField('isAvailable')}
              className="h-5 w-5 shrink-0 accent-tomato-500"
            />
          </label>
        </form>
      </Modal>

      {/* DELETE MODAL */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => (!deleting ? setDeleteTarget(null) : null)}
        title="Remove this dish?"
        subtitle={deleteTarget?.name}
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setDeleteTarget(null)} disabled={deleting} className="btn btn-secondary">
              Keep dish
            </button>
            <button type="button" onClick={confirmDelete} disabled={deleting} className="btn bg-red-600 text-white hover:bg-red-700">
              {deleting ? <Spinner size={15} /> : <Trash2 size={15} />} {deleting ? 'Removing…' : 'Remove dish'}
            </button>
          </>
        }
      >
        {deleteError && (
          <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
            {deleteError}
          </p>
        )}
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-xs leading-5 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle size={17} className="mt-0.5 shrink-0" />
          <p>
            <strong>{deleteTarget?.name}</strong> will be removed from your menu immediately. Existing orders keep their recorded items and prices. If you only want
            to pause sales, edit the dish and turn off availability instead.
          </p>
        </div>
      </Modal>
    </div>
  )
}
