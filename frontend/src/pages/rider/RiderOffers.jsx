import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Bike,
  CheckCircle2,
  Clock3,
  MapPin,
  PackageCheck,
  Radio,
  RefreshCw,
  Store,
  Timer,
  TrendingUp,
  WifiOff,
  XCircle,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import { EmptyState, ErrorState, Skeleton, Spinner } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import { useAuth } from '../../hooks/useAuth'
import { useTracking } from '../../hooks/useTracking'
import riderService from '../../services/riderService'
import { formatCurrency, shortId } from '../../utils/format'

const OFFER_WINDOW_SECONDS = 30
const GONE_CODES = ['OFFER_EXPIRED', 'OFFER_NOT_ACTIVE', 'OFFER_ALREADY_ACCEPTED', 'ORDER_ALREADY_ASSIGNED', 'ORDER_NOT_ASSIGNABLE']

export default function RiderOffers() {
  const { refreshProfile } = useAuth()
  const { socket } = useTracking()
  const toast = useToast()
  const navigate = useNavigate()
  const [rider, setRider] = useState(null)
  const [offers, setOffers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [nowTick, setNowTick] = useState(Date.now())
  const [busy, setBusy] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const clockOffsetRef = useRef(0)

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    try {
      const me = await riderService.me()
      setRider(me.rider)
      const response = await riderService.offers(me.rider.id)
      clockOffsetRef.current = response.serverTime ? new Date(response.serverTime).getTime() - Date.now() : 0
      setOffers(response.offers || [])
      setError('')
    } catch (err) {
      if (!silent) setError(err.message || 'Could not load your offers.')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, reloadKey])

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 500)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load({ silent: true })
    }, 12000)
    return () => window.clearInterval(timer)
  }, [load])

  useEffect(() => {
    if (!socket) return undefined
    const onNew = (offer) => {
      toast.info(`New offer from ${offer?.restaurant?.name || 'a nearby kitchen'}. Respond within 30 seconds.`)
      setReloadKey((value) => value + 1)
      void refreshProfile()
    }
    const onExpired = (payload) => {
      const id = payload?.offer_id
      if (id) setOffers((current) => current.filter((offer) => offer.offer_id !== id && offer.id !== id))
      void refreshProfile()
      void load({ silent: true })
    }
    const onAccepted = (payload) => {
      const id = payload?.offer_id || payload?.id
      if (id) setOffers((current) => current.filter((offer) => offer.offer_id !== id && offer.id !== id))
    }
    socket.on('offer:new', onNew)
    socket.on('offer:expired', onExpired)
    socket.on('offer:accepted', onAccepted)
    return () => {
      socket.off('offer:new', onNew)
      socket.off('offer:expired', onExpired)
      socket.off('offer:accepted', onAccepted)
    }
  }, [socket, toast, refreshProfile, load])

  const remainingFor = useCallback(
    (offer) => Math.max(0, Math.ceil((new Date(offer.expiresAt).getTime() - (nowTick + clockOffsetRef.current)) / 1000)),
    [nowTick],
  )

  const anyExpired = offers.some((offer) => remainingFor(offer) <= 0)

  useEffect(() => {
    if (!anyExpired) return undefined
    const timer = window.setTimeout(() => load({ silent: true }), 900)
    return () => window.clearTimeout(timer)
  }, [anyExpired, load])

  const online = rider?.availability === 'online'
  const atCapacity = Boolean(rider && rider.activeOrders >= rider.capacity)
  const stale = Boolean(rider?.isStale)

  const accept = async (offer) => {
    if (!rider || busy) return
    if (remainingFor(offer) <= 0) {
      toast.error('This offer has expired. It will be offered to another rider.')
      void load({ silent: true })
      return
    }
    if (atCapacity) {
      toast.error('You have reached your delivery capacity. Complete an active delivery first.')
      return
    }
    if (!online) {
      toast.error('Go online before accepting offers.')
      return
    }
    setBusy(`accept:${offer.offer_id}`)
    try {
      const data = await riderService.acceptOffer(rider.id, offer.offer_id)
      toast.success(
        data.idempotent
          ? 'This offer was already accepted. Opening your delivery workspace.'
          : `Offer accepted. Head to ${offer.restaurant?.name || 'the restaurant'} for pickup.`,
      )
      void refreshProfile()
      navigate('/rider/active', { state: { focusOrderId: data.order?.id || offer.order_id } })
    } catch (err) {
      toast.error(err.message || 'Could not accept this offer.')
      if (GONE_CODES.includes(err.code)) {
        setOffers((current) => current.filter((entry) => entry.offer_id !== offer.offer_id))
      }
      if (err.code === 'RIDER_AT_CAPACITY' || err.code === 'RIDER_OFFLINE' || err.code === 'OFFER_EXPIRED') {
        void load({ silent: true })
      }
    } finally {
      setBusy('')
    }
  }

  const reject = async (offer) => {
    if (!rider || busy) return
    setBusy(`reject:${offer.offer_id}`)
    try {
      await riderService.rejectOffer(rider.id, offer.offer_id)
      setOffers((current) => current.filter((entry) => entry.offer_id !== offer.offer_id))
      toast.info('Offer rejected. Tomato will offer the order to the next nearest rider.')
      void refreshProfile()
      void load({ silent: true })
    } catch (err) {
      toast.error(err.message || 'Could not reject this offer.')
      if (GONE_CODES.includes(err.code)) {
        setOffers((current) => current.filter((entry) => entry.offer_id !== offer.offer_id))
      }
      void load({ silent: true })
    } finally {
      setBusy('')
    }
  }

  const capacityPercent = rider?.capacity ? Math.min(100, Math.round((rider.activeOrders / rider.capacity) * 100)) : 0

  return (
    <div>
      <PageHeader
        eyebrow="Rider · Offers"
        title="Available offers"
        subtitle="Offers are sent to the nearest eligible rider first and expire after 30 seconds. Accept only if you can head to the kitchen now."
        actions={
          <>
            <button type="button" onClick={() => load()} disabled={loading} className="btn btn-secondary">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <Link to="/rider/active" className="btn btn-primary">
              <Bike size={16} /> Active delivery
            </Link>
          </>
        }
      />

      {error && !rider ? (
        <ErrorState title="Offers unavailable" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
      ) : (
        <>
          {/* STATUS STRIP */}
          {loading && !rider ? (
            <div className="grid gap-4 sm:grid-cols-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <Skeleton key={index} className="h-24 rounded-2xl" />
              ))}
            </div>
          ) : rider ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="card flex items-center gap-3.5 p-4">
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${online && !stale ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-300'}`}>
                  {online && !stale ? <Radio size={19} /> : <WifiOff size={19} />}
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">Availability</p>
                  <p className="mt-0.5 text-sm font-bold text-main">{online && !stale ? 'Online · ready for offers' : online ? 'Online · location stale' : 'Offline'}</p>
                  {(!online || stale) && (
                    <Link to="/rider" className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold text-tomato-500 hover:underline">
                      Open overview to go online <ArrowRight size={11} />
                    </Link>
                  )}
                </div>
              </div>
              <div className="card flex items-center gap-3.5 p-4">
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${atCapacity ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300' : 'bg-tomato-50 text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300'}`}>
                  <TrendingUp size={19} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">Capacity used</p>
                  <p className="mt-0.5 text-sm font-bold text-main">
                    {rider.activeOrders} / {rider.capacity} active deliveries
                  </p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
                    <div className={`h-full rounded-full ${atCapacity ? 'bg-amber-500' : 'bg-tomato-500'}`} style={{ width: `${capacityPercent}%` }} />
                  </div>
                </div>
              </div>
              <div className="card flex items-center gap-3.5 p-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300">
                  <Timer size={19} />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted">Live offers</p>
                  <p className="mt-0.5 text-sm font-bold text-main">
                    {offers.length} waiting · 30s window
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">Offers are real-time and time-limited.</p>
                </div>
              </div>
            </div>
          ) : null}

          {/* WARNINGS */}
          <div className="mt-4 space-y-3">
            {rider && !online && (
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-[var(--surface)] px-4 py-3.5 text-sm text-main sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
                <p className="inline-flex items-start gap-2.5">
                  <WifiOff size={17} className="mt-0.5 shrink-0 text-slate-400" />
                  <span>
                    <strong>You are offline.</strong> Dispatch never offers new orders to offline riders, and the API will reject an accept attempt.
                  </span>
                </p>
                <Link to="/rider" className="btn btn-primary btn-sm shrink-0">
                  Go online in overview
                </Link>
              </div>
            )}
            {rider && online && stale && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-xs leading-5 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <p>
                  Your location is stale. Dispatch only offers orders to online riders with a fresh location ping (within 60 seconds). Go offline and back online
                  from the overview with location access allowed.
                </p>
              </div>
            )}
            {atCapacity && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-xs leading-5 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <p>
                  <strong>You are at full capacity ({rider.activeOrders}/{rider.capacity}).</strong> Complete an active delivery before accepting another order.
                  Tomato enforces the capacity limit on the server, so accepting will be rejected.
                </p>
              </div>
            )}
          </div>

          {/* OFFERS */}
          <section className="mt-5">
            {loading && !rider ? (
              <div className="grid gap-5 xl:grid-cols-2">
                {Array.from({ length: 2 }).map((_, index) => (
                  <div key={index} className="card space-y-4 p-5">
                    <div className="flex justify-between gap-3">
                      <Skeleton className="h-4 w-36" />
                      <Skeleton className="h-7 w-20 rounded-full" />
                    </div>
                    <Skeleton className="h-1.5 w-full" />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Skeleton className="h-24 rounded-xl" />
                      <Skeleton className="h-24 rounded-xl" />
                    </div>
                    <Skeleton className="h-12 w-full rounded-xl" />
                    <Skeleton className="h-10 w-full rounded-xl" />
                  </div>
                ))}
              </div>
            ) : offers.length === 0 ? (
              <div className="card">
                {online && !stale ? (
                  <EmptyState
                    icon={Radio}
                    title="No offers right now"
                    description="Keep this page open. When a nearby kitchen marks a paid order READY, Tomato offers it to the nearest online rider with free capacity — and it appears here instantly."
                    action={
                      <button type="button" onClick={() => load()} className="btn btn-secondary">
                        <RefreshCw size={15} /> Check again
                      </button>
                    }
                  />
                ) : (
                  <EmptyState
                    icon={WifiOff}
                    title="You are not receiving offers"
                    description="Go online from your overview and allow location access. Dispatch only sends offers to online riders with a fresh location ping and free capacity."
                    action={
                      <Link to="/rider" className="btn btn-primary">
                        <Radio size={16} /> Open overview
                      </Link>
                    }
                  />
                )}
              </div>
            ) : (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <p>
                    <strong className="text-main">{offers.length}</strong> live offer{offers.length === 1 ? '' : 's'} · nearest-kitchen dispatch · 30 second expiry
                  </p>
                  <p className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Offers update in real time
                  </p>
                </div>
                <div className="grid gap-5 xl:grid-cols-2">
                  {offers.map((offer) => {
                    const remaining = remainingFor(offer)
                    const expired = remaining <= 0
                    const acceptBusy = busy === `accept:${offer.offer_id}`
                    const rejectBusy = busy === `reject:${offer.offer_id}`
                    const percent = Math.max(0, Math.min(100, Math.round((remaining / OFFER_WINDOW_SECONDS) * 100)))
                    const tone = remaining <= 5 ? 'red' : remaining <= 15 ? 'amber' : 'emerald'
                    const countdownStyle = {
                      red: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/25',
                      amber: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/25',
                      emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25',
                    }[tone]
                    const barStyle = { red: 'bg-red-500', amber: 'bg-amber-500', emerald: 'bg-emerald-500' }[tone]
                    const acceptDisabled = expired || atCapacity || !online || stale || Boolean(busy)
                    return (
                      <article
                        key={offer.offer_id}
                        className={`card overflow-hidden ${remaining <= 5 && !expired ? 'ring-2 ring-red-300/70 dark:ring-red-500/40' : ''} ${expired ? 'opacity-75' : ''}`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
                          <div className="min-w-0">
                            <p className="font-mono text-[11px] font-bold text-tomato-600 dark:text-tomato-300">Offer #{shortId(offer.offer_id, 8)}</p>
                            <p className="mt-0.5 font-mono text-[11px] text-muted">Order #{shortId(offer.order_id)}</p>
                          </div>
                          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-extrabold ${expired ? 'border-line bg-[var(--surface-2)] text-muted' : countdownStyle}`}>
                            <Timer size={14} />
                            {expired ? 'Offer expired' : `Expires in ${remaining}s`}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-[var(--surface-2)]">
                          <div className={`h-full transition-all duration-500 ease-linear ${expired ? 'bg-slate-300' : barStyle}`} style={{ width: `${expired ? 0 : percent}%` }} />
                        </div>

                        <div className="space-y-4 p-5">
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="rounded-2xl border border-line bg-[var(--surface-2)] p-4">
                              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-tomato-500">
                                <Store size={12} /> Pickup kitchen
                              </p>
                              <p className="mt-2 truncate text-sm font-bold text-main">{offer.restaurant?.name || 'Restaurant'}</p>
                              <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted">{offer.restaurant?.address || 'See restaurant details'}</p>
                              <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-main">
                                <Bike size={12} className="text-tomato-500" /> {offer.pickupDistanceKm ?? offer.distanceKm ?? 0} km from you
                              </p>
                            </div>
                            <div className="rounded-2xl border border-line bg-[var(--surface-2)] p-4">
                              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-tomato-500">
                                <MapPin size={12} /> Delivery destination
                              </p>
                              <p className="mt-2 line-clamp-2 text-sm font-bold leading-5 text-main">{offer.deliveryAddress || 'Customer address'}</p>
                              <p className="mt-1 text-xs leading-5 text-muted">
                                {offer.deliveryDistanceKm ?? 0} km delivery leg from the kitchen
                              </p>
                              <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-main">
                                <PackageCheck size={12} className="text-tomato-500" /> {offer.itemCount || 0} item{offer.itemCount === 1 ? '' : 's'} · {formatCurrency(offer.orderTotal, offer.currency)}
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2.5">
                            <div className="rounded-xl bg-[var(--surface-2)] px-3 py-2.5 text-center">
                              <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted">Total route</p>
                              <p className="mt-1 font-display text-base font-extrabold text-main">{offer.totalDistanceKm ?? 0} km</p>
                            </div>
                            <div className="rounded-xl bg-[var(--surface-2)] px-3 py-2.5 text-center">
                              <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted">Est. duration</p>
                              <p className="mt-1 font-display text-base font-extrabold text-main">~{offer.etaMinutes ?? offer.estimatedDeliveryDurationMinutes ?? 0} min</p>
                            </div>
                            <div className="rounded-xl bg-[var(--surface-2)] px-3 py-2.5 text-center">
                              <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted">Order value</p>
                              <p className="mt-1 font-display text-base font-extrabold text-main">{formatCurrency(offer.orderTotal, offer.currency)}</p>
                            </div>
                          </div>

                          {(offer.items || []).length > 0 && (
                            <div className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
                              <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">Items to collect</p>
                              <p className="mt-1 text-xs leading-5 text-main">
                                {(offer.items || []).map((item) => `${item.quantity}× ${item.name}`).join(', ')}
                              </p>
                            </div>
                          )}

                          <p className="text-[11px] leading-5 text-muted">
                            Distance and duration are estimates. The offer is locked to you for {OFFER_WINDOW_SECONDS} seconds; if it is not accepted, Tomato expires it
                            and moves to the next nearest eligible rider.
                          </p>

                          <div className="flex flex-col gap-2.5 border-t border-line pt-4 sm:flex-row">
                            <button
                              type="button"
                              onClick={() => accept(offer)}
                              disabled={acceptDisabled}
                              className="btn btn-primary btn-lg flex-1"
                            >
                              {acceptBusy ? <Spinner size={17} /> : <CheckCircle2 size={17} />}
                              {expired
                                ? 'Offer expired'
                                : atCapacity
                                  ? 'At full capacity'
                                  : !online
                                    ? 'Go online to accept'
                                    : stale
                                      ? 'Location stale'
                                      : acceptBusy
                                        ? 'Accepting…'
                                        : 'Accept Offer'}
                            </button>
                            <button
                              type="button"
                              onClick={() => reject(offer)}
                              disabled={expired || Boolean(busy)}
                              className="btn btn-secondary btn-lg sm:w-auto"
                            >
                              {rejectBusy ? <Spinner size={17} /> : <XCircle size={17} />}
                              {rejectBusy ? 'Rejecting…' : 'Reject Offer'}
                            </button>
                          </div>
                          {atCapacity && !expired && (
                            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              <Clock3 size={13} /> Finish an active delivery to free a capacity slot.
                            </p>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>
              </>
            )}
          </section>

          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {[
              { icon: Radio, title: 'Nearest rider first', text: 'Dispatch sorts online, fresh riders by distance from the kitchen.' },
              { icon: Timer, title: '30-second offers', text: 'Unanswered offers expire and are automatically offered to the next rider.' },
              { icon: CheckCircle2, title: 'Hard guarantees', text: 'A server-side capacity check and order claim prevent overloading and double assignment.' },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div key={item.title} className="rounded-2xl border border-line bg-[var(--surface)] p-4">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-tomato-50 text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300">
                    <Icon size={17} />
                  </span>
                  <p className="mt-3 text-sm font-bold text-main">{item.title}</p>
                  <p className="mt-1 text-xs leading-5 text-muted">{item.text}</p>
                </div>
              )
            })}
          </div>

          {rider && (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-muted">
              <StatusBadge status={online && !stale ? 'online' : 'offline'} label={online && !stale ? 'Online' : 'Offline'} size="xs" />
              <span>Rider #{shortId(rider.id)}</span>
            </div>
          )}
        </>
      )}
    </div>
  )
}
