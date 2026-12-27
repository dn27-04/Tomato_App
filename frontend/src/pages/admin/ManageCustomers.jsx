import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Mail, Phone, RefreshCw, Search, UserCheck, UserX, Users, X } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import Pagination from '../../components/Pagination'
import Modal from '../../components/Modal'
import { EmptyState, ErrorState, Spinner, TableSkeleton } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import adminService from '../../services/adminService'
import { formatCurrency, formatDate, shortId } from '../../utils/format'

const LIMIT = 10
const ACTIVE_TABS = [
  { value: 'all', label: 'All customers', param: undefined },
  { value: 'active', label: 'Active', param: 'true' },
  { value: 'inactive', label: 'Deactivated', param: 'false' },
]

export default function ManageCustomers() {
  const toast = useToast()
  const [activeTab, setActiveTab] = useState('all')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [customers, setCustomers] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [target, setTarget] = useState(null)
  const [modalError, setModalError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const tab = ACTIVE_TABS.find((entry) => entry.value === activeTab) || ACTIVE_TABS[0]
      const params = { page, limit: LIMIT }
      if (tab.param) params.active = tab.param
      if (search) params.search = search
      const data = await adminService.customers(params)
      setCustomers(data.customers || [])
      const pagination = data.pagination || {}
      setTotal(pagination.total ?? data.total ?? 0)
      setPages(pagination.pages ?? Math.max(1, Math.ceil((pagination.total ?? data.total ?? 0) / LIMIT)))
    } catch (err) {
      setError(err.message || 'Could not load customers.')
    } finally {
      setLoading(false)
    }
  }, [page, activeTab, search, reloadKey])

  useEffect(() => {
    void load()
  }, [load])

  const hasFilters = Boolean(activeTab !== 'all' || search)

  const selectTab = (value) => {
    setActiveTab(value)
    setPage(1)
  }

  const clearFilters = () => {
    setActiveTab('all')
    setSearch('')
    setSearchInput('')
    setPage(1)
  }

  const submitSearch = (event) => {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  const openToggle = (customer) => {
    setTarget(customer)
    setModalError('')
  }

  const closeToggle = () => {
    if (saving) return
    setTarget(null)
    setModalError('')
  }

  const confirmToggle = async () => {
    if (!target) return
    setSaving(true)
    setModalError('')
    try {
      const next = !target.isActive
      await adminService.toggleCustomer(target.id, next)
      toast.success(`${target.name} ${next ? 'activated' : 'deactivated'}.`)
      setTarget(null)
      setReloadKey((value) => value + 1)
    } catch (err) {
      setModalError(err.message || 'Could not update this customer account.')
    } finally {
      setSaving(false)
    }
  }

  const activating = target && !target.isActive

  return (
    <div>
      <PageHeader
        eyebrow="Admin · Customers"
        title="Customer management"
        subtitle="Search customer accounts, review order history and spending, and activate or deactivate access."
        actions={
          <button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={loading} className="btn btn-secondary">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      <div className="card mb-5 p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {ACTIVE_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => selectTab(tab.value)}
                className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-bold transition ${
                  activeTab === tab.value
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
              placeholder="Search customer name, email or phone…"
              className="input pl-9 pr-20"
              aria-label="Search customers"
            />
            <button type="submit" className="btn btn-secondary btn-sm absolute right-1.5 top-1/2 -translate-y-1/2">
              Search
            </button>
          </form>
        </div>
        {hasFilters && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-muted">
            <span>Filters:</span>
            {activeTab !== 'all' && (
              <button type="button" onClick={() => selectTab('all')} className="chip">
                {ACTIVE_TABS.find((tab) => tab.value === activeTab)?.label} <X size={12} />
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
        <ErrorState title="Customers could not be loaded" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
      ) : loading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : customers.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Users}
            title={hasFilters ? 'No customers match these filters' : 'No customers yet'}
            description={hasFilters ? 'Try a different account state or clear the search.' : 'Customers appear here after they create an account.'}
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
            <strong className="text-main">{total}</strong> customer{total === 1 ? '' : 's'} found
          </div>
          <div className="table-shell">
            <div className="scroll-thin overflow-x-auto">
              <table className="table-base min-w-[860px]">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Phone</th>
                    <th>Orders</th>
                    <th>Total spent</th>
                    <th>Joined</th>
                    <th>Account</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr key={customer.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl font-display text-xs font-bold text-white ${customer.isActive ? 'bg-navy-900 dark:bg-tomato-500' : 'bg-slate-400'}`}>
                            {(customer.name || 'C').split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <p className="max-w-[180px] truncate text-xs font-bold text-main">{customer.name}</p>
                            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted"><Mail size={11} /> {customer.email}</p>
                            <p className="mt-0.5 font-mono text-[10px] text-muted">#{shortId(customer.id, 8)}</p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="inline-flex items-center gap-1.5 text-xs text-main">
                          <Phone size={12} className="text-muted" /> {customer.phone || '—'}
                        </span>
                      </td>
                      <td>
                        <span className="block text-xs font-bold text-main">{customer.stats?.totalOrders ?? 0} total</span>
                        <span className="mt-0.5 block text-[11px] text-muted">{customer.stats?.activeOrders ?? 0} active</span>
                      </td>
                      <td className="whitespace-nowrap font-display text-sm font-extrabold text-main">{formatCurrency(customer.stats?.totalSpent ?? 0)}</td>
                      <td className="whitespace-nowrap text-xs text-muted">{formatDate(customer.createdAt)}</td>
                      <td>
                        <StatusBadge status={customer.isActive ? 'available' : 'offline'} label={customer.isActive ? 'Active' : 'Deactivated'} size="xs" />
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => openToggle(customer)}
                          className={`btn btn-sm ${customer.isActive ? 'btn-ghost text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10' : 'btn-secondary'}`}
                        >
                          {customer.isActive ? <UserX size={14} /> : <UserCheck size={14} />}
                          {customer.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <Pagination page={page} pages={pages} total={total} limit={LIMIT} onPageChange={setPage} />
        </>
      )}

      <Modal
        open={Boolean(target)}
        onClose={closeToggle}
        title={activating ? 'Activate this customer account?' : 'Deactivate this customer account?'}
        subtitle={target ? `${target.name} · ${target.email}` : ''}
        size="sm"
        footer={
          <>
            <button type="button" onClick={closeToggle} disabled={saving} className="btn btn-secondary">
              Keep as is
            </button>
            <button
              type="button"
              onClick={confirmToggle}
              disabled={saving}
              className={`btn ${activating ? 'btn-primary' : 'bg-red-600 text-white hover:bg-red-700'}`}
            >
              {saving ? <Spinner size={15} /> : activating ? <UserCheck size={15} /> : <UserX size={15} />}
              {saving ? 'Saving…' : activating ? 'Activate account' : 'Deactivate account'}
            </button>
          </>
        }
      >
        {target && (
          <div className="space-y-3">
            {modalError && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                {modalError}
              </p>
            )}
            <div
              className={`flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-xs leading-5 ${
                activating
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200'
                  : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200'
              }`}
            >
              {activating ? <CheckCircle2 size={17} className="mt-0.5 shrink-0" /> : <AlertTriangle size={17} className="mt-0.5 shrink-0" />}
              <p>
                {activating
                  ? 'The customer will be able to log in and place orders again. Existing orders and payment records are not changed.'
                  : 'A deactivated customer cannot log in or place new orders. Existing orders keep moving through the normal lifecycle and staff can still view the account history.'}
              </p>
            </div>
            <p className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-[11px] leading-5 text-muted">
              This customer has {target.stats?.totalOrders ?? 0} order(s) and has paid {formatCurrency(target.stats?.totalSpent ?? 0)} so far.
            </p>
          </div>
        )}
      </Modal>
    </div>
  )
}
