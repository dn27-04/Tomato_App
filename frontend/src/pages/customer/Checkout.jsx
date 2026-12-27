import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  Bike,
  CheckCircle2,
  Clock3,
  Crosshair,
  Loader2,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Store,
  Utensils,
  Wallet,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import Map from '../../components/Map'
import { EmptyState, Skeleton } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import { useCart } from '../../context/CartContext'
import orderService from '../../services/orderService'
import { getCurrentPosition, toLatLng } from '../../utils/geo'
import { formatCurrency } from '../../utils/format'

const DEFAULT_CENTER = { lat: 9.9252, lng: 78.1198 }

export default function Checkout() {
  const cart = useCart()
  const navigate = useNavigate()
  const toast = useToast()
  const [center, setCenter] = useState(DEFAULT_CENTER)
  const [coords, setCoords] = useState(null)
  const [address, setAddress] = useState('')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [restaurantInfo, setRestaurantInfo] = useState(null)
  const [restaurantLoading, setRestaurantLoading] = useState(true)
  const [locating, setLocating] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const idempotencyKey = useRef(orderService.newIdempotencyKey())

  const restaurantId = cart.restaurant?.id

  useEffect(() => {
    if (!restaurantId) return undefined
    let active = true
    setRestaurantLoading(true)
    orderService
      .restaurant(restaurantId)
      .then((data) => {
        if (!active) return
        setRestaurantInfo(data.restaurant)
        const location = toLatLng(data.restaurant?.location)
        if (location) setCenter(location)
      })
      .catch(() => {
        if (active) setRestaurantInfo(null)
      })
      .finally(() => {
        if (active) setRestaurantLoading(false)
      })
    return () => {
      active = false
    }
  }, [restaurantId])

  if (!cart.items.length || !cart.restaurant) {
    return (
      <div>
        <PageHeader eyebrow="Customer · Checkout" title="Checkout" subtitle="Confirm your delivery details and place the order." />
        <div className="card">
          <EmptyState
            icon={ShoppingBag}
            title="Your cart is empty"
            description="Add a few dishes before heading to checkout."
            action={
              <Link to="/customer/restaurants" className="btn btn-primary">
                <Utensils size={16} /> Browse restaurants
              </Link>
            }
          />
        </div>
      </div>
    )
  }

  const closed = restaurantInfo && restaurantInfo.isAvailable === false
  const restaurantLocation = toLatLng(restaurantInfo?.location)

  const pickOnMap = (point) => {
    if (!Number.isFinite(point?.lat) || !Number.isFinite(point?.lng)) return
    setCoords(point)
    if (errors.coords) setErrors((current) => ({ ...current, coords: undefined }))
  }

  const useCurrentLocation = async () => {
    setLocating(true)
    try {
      const position = await getCurrentPosition()
      const point = { lat: position.lat, lng: position.lng }
      setCoords(point)
      setCenter(point)
      setErrors((current) => ({ ...current, coords: undefined }))
      toast.success('Location captured. Add a flat number or landmark to the address.')
    } catch (error) {
      toast.error(error.message || 'Could not read your location.')
    } finally {
      setLocating(false)
    }
  }

  const validate = () => {
    const next = {}
    if (address.trim().length < 5) next.address = 'Enter your full delivery address (at least 5 characters).'
    if (!coords) next.coords = 'Drop your delivery pin on the map or use your current location.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const onSubmit = async (event) => {
    event.preventDefault()
    setFormError('')
    if (closed) {
      setFormError('This restaurant is not accepting orders right now.')
      return
    }
    if (!validate()) return
    setSubmitting(true)
    try {
      const payload = {
        restaurantId: cart.restaurant.id,
        items: cart.items.map((item) => ({ menuItemId: item.menuItemId, quantity: item.quantity })),
        deliveryAddress: address.trim(),
        deliveryLocation: { lat: coords.lat, lng: coords.lng },
      }
      const data = await orderService.place(payload, idempotencyKey.current)
      cart.clearCart()
      toast.success(
        data.idempotentReplay
          ? 'This order was already placed. Opening it now.'
          : 'Order placed. Complete payment to confirm it.',
      )
      navigate(`/customer/orders/${data.id}/confirmation`, { replace: true })
    } catch (error) {
      if (error.code === 'EMAIL_EXISTS' || error.code === 'IDEMPOTENCY_KEY_REQUIRED') {
        idempotencyKey.current = orderService.newIdempotencyKey()
      }
      setFormError(error.message || 'Could not place your order. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const mapMarkers = []
  if (restaurantLocation) {
    mapMarkers.push({
      id: 'pickup',
      type: 'restaurant',
      position: restaurantLocation,
      title: restaurantInfo?.name || 'Restaurant',
      description: 'Pickup kitchen',
    })
  }
  if (coords) {
    mapMarkers.push({
      id: 'delivery',
      type: 'destination',
      position: coords,
      title: 'Deliver here',
      description: address.trim() || 'Your delivery point',
      pulse: true,
    })
  }
  const mapCenter = restaurantLocation || center

  return (
    <div>
      <Link to="/customer/cart" className="btn btn-ghost btn-sm mb-3">
        <ArrowLeft size={15} /> Back to cart
      </Link>
      <PageHeader
        eyebrow="Customer · Checkout"
        title="Checkout"
        subtitle="Tell us where to deliver, pin the exact spot on the map, then place your order. Payment is confirmed separately by a signed provider webhook."
      />

      {closed && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
          <AlertCircle size={17} className="mt-0.5 shrink-0" />
          <p>
            <strong>{restaurantInfo.name} is closed right now.</strong> You cannot place this order until the kitchen reopens. Your cart is saved.
          </p>
        </div>
      )}

      <form onSubmit={onSubmit} noValidate className="grid items-start gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="min-w-0 space-y-5">
          {formError && (
            <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
              <AlertCircle size={17} className="mt-0.5 shrink-0" />
              <p className="leading-6">{formError}</p>
            </div>
          )}

          {/* DELIVERY ADDRESS */}
          <section className="card p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-tomato-50 text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300">
                <MapPin size={19} />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold text-main">Delivery address</h2>
                <p className="text-xs text-muted">Where should the rider bring your order?</p>
              </div>
            </div>
            <div className="mt-5">
              <label htmlFor="delivery-address" className="label">
                Full address
              </label>
              <textarea
                id="delivery-address"
                rows={3}
                value={address}
                onChange={(event) => {
                  setAddress(event.target.value)
                  if (errors.address) setErrors((current) => ({ ...current, address: undefined }))
                }}
                placeholder="Flat / house number, street, area, landmark, city"
                className={`input resize-none ${errors.address ? 'input-error' : ''}`}
                aria-invalid={Boolean(errors.address)}
                aria-describedby={errors.address ? 'delivery-address-error' : undefined}
                maxLength={400}
              />
              {errors.address ? (
                <p id="delivery-address-error" className="form-error">{errors.address}</p>
              ) : (
                <p className="mt-1.5 text-[11px] text-muted">Include a landmark to help the rider find you quickly.</p>
              )}
            </div>
          </section>

          {/* MAP PICKER */}
          <section className="card p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-tomato-50 text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300">
                  <Crosshair size={19} />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-main">Pin your delivery point</h2>
                  <p className="text-xs text-muted">Click anywhere on the map, or use your current location.</p>
                </div>
              </div>
              <button type="button" onClick={useCurrentLocation} disabled={locating} className="btn btn-secondary btn-sm shrink-0">
                {locating ? <Loader2 size={14} className="animate-spin" /> : <Crosshair size={14} />}
                {locating ? 'Locating…' : 'Use my current location'}
              </button>
            </div>

            <div className="relative mt-4">
              <Map
                height="330px"
                center={mapCenter}
                zoom={14}
                markers={mapMarkers}
                onMapClick={pickOnMap}
                autoFit={false}
                fitKey={`${mapCenter.lat.toFixed(5)},${mapCenter.lng.toFixed(5)}`}
              />
              <span className="pointer-events-none absolute left-3 top-3 z-[500] inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-bold text-navy-900 shadow-sm">
                <MapPin size={12} className="text-tomato-500" /> Click the map to move your pin
              </span>
            </div>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              {coords ? (
                <span className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
                  <CheckCircle2 size={15} /> Pin set at {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                </span>
              ) : (
                <span className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-700 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
                  <MapPin size={15} /> No delivery pin yet
                </span>
              )}
              {restaurantLocation && (
                <span className="text-[11px] text-muted">
                  Pickup kitchen: <strong className="text-main">{restaurantInfo?.name}</strong>
                </span>
              )}
            </div>
            {errors.coords && <p className="form-error">{errors.coords}</p>}
          </section>

          {/* PAYMENT METHOD */}
          <section className="card p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300">
                <Wallet size={19} />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold text-main">Payment</h2>
                <p className="text-xs text-muted">Secure server-verified mock provider</p>
              </div>
            </div>
            <div className="mt-5 rounded-2xl border border-line bg-[var(--surface-2)] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-main">Mock payment provider</p>
                  <p className="mt-1 text-xs leading-5 text-muted">
                    After you place the order, you will complete payment on the confirmation page. The provider event is signed with HMAC-SHA256 and
                    verified on the server before the restaurant accepts your order.
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                  Pending
                </span>
              </div>
              <ul className="mt-4 grid gap-2 text-[11px] leading-5 text-muted sm:grid-cols-2">
                <li className="inline-flex items-start gap-1.5">
                  <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-500" /> The browser never sends a payment amount
                </li>
                <li className="inline-flex items-start gap-1.5">
                  <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-500" /> Signed webhook + replay protection
                </li>
                <li className="inline-flex items-start gap-1.5">
                  <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-500" /> Order accepted only after payment is verified
                </li>
                <li className="inline-flex items-start gap-1.5">
                  <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-500" /> Duplicate order requests are blocked by an idempotency key
                </li>
              </ul>
            </div>
          </section>
        </div>

        {/* ORDER SUMMARY */}
        <aside className="lg:sticky lg:top-24">
          <div className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-main">Order summary</h2>
              <ShoppingBag size={18} className="text-tomato-500" />
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
              <Store size={16} className="shrink-0 text-tomato-500" />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-main">{cart.restaurant.name}</p>
                <p className="truncate text-[11px] text-muted">{cart.restaurant.address}</p>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {cart.items.map((item) => (
                <div key={item.menuItemId} className="flex items-start justify-between gap-3 text-sm">
                  <p className="min-w-0 flex-1 text-main">
                    <span className="font-bold text-tomato-500">{item.quantity}×</span> {item.name}
                  </p>
                  <span className="shrink-0 font-semibold text-main">{formatCurrency(item.price * item.quantity)}</span>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-2.5 border-t border-line pt-4 text-sm">
              <div className="flex justify-between text-muted">
                <span>Subtotal</span>
                <span className="font-semibold text-main">{formatCurrency(cart.subtotal)}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Delivery fee</span>
                <span className="font-semibold text-main">{cart.deliveryFee === 0 ? 'Free' : formatCurrency(cart.deliveryFee)}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Taxes (5%)</span>
                <span className="font-semibold text-main">{formatCurrency(cart.tax)}</span>
              </div>
              <div className="flex items-center justify-between border-t border-line pt-3 font-display text-xl font-extrabold text-main">
                <span>Total</span>
                <span>{formatCurrency(cart.total)}</span>
              </div>
              <p className="text-[11px] leading-5 text-muted">
                {restaurantLoading ? 'Checking live menu prices…' : 'The server recalculates every price and total when the order is placed.'}
              </p>
            </div>

            <button type="submit" disabled={submitting || closed} className="btn btn-primary btn-lg mt-5 w-full">
              {submitting ? (
                <>
                  <Loader2 size={17} className="animate-spin" /> Placing your order…
                </>
              ) : (
                <>
                  <Bike size={17} /> Place order · {formatCurrency(cart.total)}
                </>
              )}
            </button>
            <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-5 text-muted">
              <Clock3 size={13} className="mt-0.5 shrink-0" />
              Next step: complete payment on the confirmation page. Your kitchen accepts the order once the signed webhook confirms it.
            </p>
            {restaurantLoading && (
              <div className="mt-4 space-y-2">
                <Skeleton className="h-3 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            )}
          </div>
        </aside>
      </form>
    </div>
  )
}
