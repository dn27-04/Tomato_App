import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bike, CheckCircle2, Clock3, History, Radio, RefreshCw } from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatCard from '../../components/StatCard'
import OrderCard from '../../components/OrderCard'
import Pagination from '../../components/Pagination'
import { CardsSkeleton, EmptyState, ErrorState, ListSkeleton } from '../../components/Loading'
import riderService from '../../services/riderService'
import orderService from '../../services/orderService'
import { formatDateTime } from '../../utils/format'

const LIMIT = 8

export default function DeliveryHistory() {
  const [rider, setRider] = useState(null)
  const [orders, setOrders] = useState([])
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [me, list] = await Promise.all([
        riderService.me(),
        orderService.list({ status: 'DELIVERED', page, limit: LIMIT, sort: 'newest' }),
      ])
      setRider(me.rider)
      setOrders(list.orders || [])
      const pagination = list.pagination || {}
      setTotal(pagination.total ?? list.total ?? 0)
      setPages(pagination.pages ?? Math.max(1, Math.ceil((pagination.total ?? list.total ?? 0) / LIMIT)))
    } catch (err) {
      setError(err.message || 'Could not load your delivery history.')
    } finally {
      setLoading(false)
    }
  }, [page, reloadKey])

  useEffect(() => {
    void load()
  }, [load])

  const stats = rider?.stats || {}
  const completed = stats.completedDeliveries ?? rider?.totalDeliveries ?? 0

  return (
    <div>
      <PageHeader
        eyebrow="Rider · History"
        title="Delivery history"
        subtitle="Every order you have delivered with Tomato. Completing a delivery frees one capacity slot immediately."
        actions={
          <>
            <button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={loading} className="btn btn-secondary">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link to="/rider/offers" className="btn btn-primary">
              <Radio size={16} /> Available offers
            </Link>
          </>
        }
      />

      {error && !rider ? (
        <ErrorState title="Delivery history unavailable" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
      ) : (
        <>
          {loading && !rider ? (
            <CardsSkeleton />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard title="Completed deliveries" value={completed} icon={CheckCircle2} accent="green" hint="All time with Tomato" />
              <StatCard title="Today's deliveries" value={stats.todayDeliveries ?? 0} icon={Clock3} accent="red" hint="Completed since midnight IST" />
              <StatCard title="Active deliveries" value={stats.activeDeliveries ?? 0} icon={Bike} accent="amber" hint="Currently in progress" />
              <StatCard
                title="Available capacity"
                value={stats.availableCapacity ?? Math.max(0, (stats.capacity ?? rider?.capacity ?? 0) - (stats.activeDeliveries ?? 0))}
                icon={Bike}
                accent="navy"
                hint={`of ${stats.capacity ?? rider?.capacity ?? 0} delivery slots`}
              />
            </div>
          )}

          <section className="mt-7">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-tomato-500">Delivered by you</p>
                <h2 className="mt-1 font-display text-xl font-bold text-main">Completed orders</h2>
              </div>
              <span className="rounded-full border border-line bg-[var(--surface)] px-3 py-1.5 text-[11px] font-semibold text-muted">
                {total} delivered order{total === 1 ? '' : 's'}
              </span>
            </div>

            {error && rider ? (
              <ErrorState title="Orders could not be refreshed" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
            ) : loading && !rider ? (
              <ListSkeleton rows={4} />
            ) : loading && orders.length === 0 ? (
              <ListSkeleton rows={4} />
            ) : orders.length === 0 ? (
              <div className="card">
                <EmptyState
                  icon={History}
                  title="No completed deliveries yet"
                  description="Once you accept an offer, pick up the order and mark it delivered, it will be recorded here in your history."
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <Link to="/rider/offers" className="btn btn-primary">
                        <Radio size={16} /> Available offers
                      </Link>
                      <Link to="/rider" className="btn btn-secondary">
                        Rider overview
                      </Link>
                    </div>
                  }
                />
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  {orders.map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      showCustomer
                      actions={
                        <>
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                            <CheckCircle2 size={13} /> Delivered {order.deliveredAt ? formatDateTime(order.deliveredAt) : '—'}
                          </span>
                          {order.customer?.name && (
                            <span className="text-[11px] text-muted">
                              Customer: <strong className="font-semibold text-main">{order.customer.name}</strong>
                            </span>
                          )}
                        </>
                      }
                    />
                  ))}
                </div>
                <Pagination page={page} pages={pages} total={total} limit={LIMIT} onPageChange={setPage} />
              </>
            )}
          </section>

          <p className="mt-6 flex items-start gap-2 rounded-2xl border border-line bg-[var(--surface)] px-4 py-3.5 text-[11px] leading-5 text-muted">
            <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-500" />
            Only orders where you were the assigned rider are listed. The backend increments your completed deliveries and releases one capacity slot atomically when
            an order becomes DELIVERED.
          </p>
        </>
      )}
    </div>
  )
}
