import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  Bike,
  Building2,
  CalendarDays,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  Phone,
  Save,
  Store,
  User,
  UserRound,
} from 'lucide-react'
import PageHeader from '../components/PageHeader'
import StatusBadge from '../components/StatusBadge'
import { Skeleton, Spinner } from '../components/Loading'
import { useToast } from '../components/Toast'
import { useAuth } from '../hooks/useAuth'
import authService from '../services/authService'
import restaurantService from '../services/restaurantService'
import { formatDate, formatDateTime, initials, timeAgo } from '../utils/format'
import { ROLE_LABELS, roleHome } from '../utils/routes'

const PHONE_RX = /^[+\d][\d\s-]{6,18}$/
const RATING_FIELDS = 'profile'

export default function Profile() {
  const { user, profile, refreshProfile } = useAuth()
  const toast = useToast()
  const role = user?.role || 'customer'

  // Personal info
  const [info, setInfo] = useState({ name: '', phone: '' })
  const [infoErrors, setInfoErrors] = useState({})
  const [infoError, setInfoError] = useState('')
  const [savingInfo, setSavingInfo] = useState(false)

  // Password
  const [pwd, setPwd] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [pwdErrors, setPwdErrors] = useState({})
  const [pwdError, setPwdError] = useState('')
  const [savingPwd, setSavingPwd] = useState(false)

  // Restaurant profile
  const [restaurant, setRestaurant] = useState(null)
  const [restaurantLoading, setRestaurantLoading] = useState(role === 'restaurant')
  const [restaurantForm, setRestaurantForm] = useState({
    name: '',
    cuisine: '',
    address: '',
    prepTimeMinutes: '15',
    deliveryFee: '0',
    image: '',
    isAvailable: true,
  })
  const [restaurantErrors, setRestaurantErrors] = useState({})
  const [restaurantError, setRestaurantError] = useState('')
  const [savingRestaurant, setSavingRestaurant] = useState(false)

  useEffect(() => {
    setInfo({ name: user?.name || '', phone: user?.phone || '' })
  }, [user?.name, user?.phone])

  const loadRestaurant = useCallback(async () => {
    if (role !== 'restaurant') return
    setRestaurantLoading(true)
    try {
      const data = await restaurantService.me()
      setRestaurant(data.restaurant)
      setRestaurantForm({
        name: data.restaurant.name || '',
        cuisine: data.restaurant.cuisine || '',
        address: data.restaurant.address || '',
        prepTimeMinutes: String(data.restaurant.prepTimeMinutes ?? 15),
        deliveryFee: String(data.restaurant.deliveryFee ?? 0),
        image: data.restaurant.image || '',
        isAvailable: data.restaurant.isAvailable !== false,
      })
    } catch (err) {
      setRestaurantError(err.message || 'Could not load your restaurant profile.')
    } finally {
      setRestaurantLoading(false)
    }
  }, [role])

  useEffect(() => {
    void loadRestaurant()
  }, [loadRestaurant])

  const saveInfo = async (event) => {
    event.preventDefault()
    setInfoError('')
    const errors = {}
    if (info.name.trim().length < 2) errors.name = 'Name must be at least 2 characters.'
    if (info.phone.trim() && !PHONE_RX.test(info.phone.trim())) errors.phone = 'Enter a valid phone number.'
    setInfoErrors(errors)
    if (Object.keys(errors).length) return
    setSavingInfo(true)
    try {
      const data = await authService.updateProfile({ name: info.name.trim(), phone: info.phone.trim() })
      await refreshProfile()
      setInfo({ name: data.user.name, phone: data.user.phone || '' })
      toast.success('Personal information updated.')
    } catch (err) {
      setInfoError(err.message || 'Could not update your profile.')
    } finally {
      setSavingInfo(false)
    }
  }

  const changePassword = async (event) => {
    event.preventDefault()
    setPwdError('')
    const errors = {}
    if (!pwd.currentPassword) errors.currentPassword = 'Enter your current password.'
    if (pwd.newPassword.length < 8) errors.newPassword = 'New password must be at least 8 characters.'
    else if (!/[A-Za-z]/.test(pwd.newPassword) || !/\d/.test(pwd.newPassword)) errors.newPassword = 'Use at least one letter and one number.'
    if (pwd.confirmPassword !== pwd.newPassword) errors.confirmPassword = 'Passwords do not match.'
    setPwdErrors(errors)
    if (Object.keys(errors).length) return
    setSavingPwd(true)
    try {
      await authService.changePassword({ currentPassword: pwd.currentPassword, newPassword: pwd.newPassword })
      setPwd({ currentPassword: '', newPassword: '', confirmPassword: '' })
      toast.success('Password changed successfully.')
    } catch (err) {
      setPwdError(err.message || 'Could not change your password.')
    } finally {
      setSavingPwd(false)
    }
  }

  const saveRestaurant = async (event) => {
    event.preventDefault()
    setRestaurantError('')
    const errors = {}
    const prep = Number(restaurantForm.prepTimeMinutes)
    const fee = Number(restaurantForm.deliveryFee)
    if (restaurantForm.name.trim().length < 2) errors.name = 'Restaurant name must be at least 2 characters.'
    if (restaurantForm.address.trim().length < 5) errors.address = 'Address must be at least 5 characters.'
    if (!Number.isFinite(prep) || prep < 1 || prep > 180) errors.prepTimeMinutes = 'Prep time must be between 1 and 180 minutes.'
    if (!Number.isFinite(fee) || fee < 0 || fee > 1000) errors.deliveryFee = 'Delivery fee must be between 0 and 1000.'
    if (restaurantForm.image.trim()) {
      try {
        const url = new URL(restaurantForm.image.trim())
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error('bad protocol')
      } catch {
        errors.image = 'Enter a valid http(s) image URL or leave it empty.'
      }
    }
    setRestaurantErrors(errors)
    if (Object.keys(errors).length) return
    setSavingRestaurant(true)
    try {
      const data = await restaurantService.updateMe({
        name: restaurantForm.name.trim(),
        cuisine: restaurantForm.cuisine.trim() || 'Multi-cuisine',
        address: restaurantForm.address.trim(),
        prepTimeMinutes: prep,
        deliveryFee: fee,
        image: restaurantForm.image.trim(),
        isAvailable: Boolean(restaurantForm.isAvailable),
      })
      setRestaurant(data.restaurant)
      await refreshProfile()
      toast.success('Restaurant profile updated.')
    } catch (err) {
      setRestaurantError(err.message || 'Could not update the restaurant profile.')
    } finally {
      setSavingRestaurant(false)
    }
  }

  const setRField = (key) => (event) => {
    const value = key === 'isAvailable' ? event.target.checked : event.target.value
    setRestaurantForm((current) => ({ ...current, [key]: value }))
    if (restaurantErrors[key]) setRestaurantErrors((current) => ({ ...current, [key]: undefined }))
  }

  if (!user) return null

  const roleIcon = { customer: UserRound, restaurant: Store, rider: Bike, admin: Building2 }[role] || UserRound
  const RoleIcon = roleIcon

  return (
    <div>
      <PageHeader
        eyebrow={`${ROLE_LABELS[role]} · Account`}
        title="Profile"
        subtitle="Manage your personal details and password. Your role and permissions are controlled by the backend."
        actions={
          <Link to={roleHome(role)} className="btn btn-secondary">
            Back to dashboard <ArrowRight size={15} />
          </Link>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.5fr]">
        {/* IDENTITY + ROLE DETAILS */}
        <div className="space-y-5">
          <section className="card overflow-hidden">
            <div className="relative h-24 bg-gradient-to-br from-tomato-500 via-tomato-600 to-navy-900">
              <div className="pointer-events-none absolute -right-6 -top-8 h-32 w-32 rounded-full bg-white/10 blur-2xl" />
            </div>
            <div className="px-5 pb-5 sm:px-6">
              <div className="-mt-9 flex items-end justify-between gap-3">
                <span className="grid h-20 w-20 place-items-center rounded-2xl border-4 border-[var(--surface)] bg-navy-900 font-display text-2xl font-extrabold text-white shadow-lift dark:bg-tomato-500">
                  {initials(user.name)}
                </span>
                <StatusBadge status={user.isActive === false ? 'offline' : 'available'} label={user.isActive === false ? 'Inactive' : 'Active account'} size="xs" />
              </div>
              <h2 className="mt-4 font-display text-xl font-extrabold tracking-tight text-main">{user.name}</h2>
              <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-muted">
                <Mail size={14} /> {user.email}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-tomato-50 px-2.5 py-1 text-[11px] font-bold text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300">
                  <RoleIcon size={12} /> {ROLE_LABELS[role]}
                </span>
                {user.createdAt && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-semibold text-muted">
                    <CalendarDays size={12} /> Joined {formatDate(user.createdAt)}
                  </span>
                )}
              </div>
            </div>
          </section>

          {role === 'rider' && profile && (
            <section className="card p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-base font-bold text-main">Rider profile</h2>
                <StatusBadge status={profile.effectiveStatus === 'available' ? 'available' : profile.effectiveStatus === 'busy' ? 'busy' : 'offline'} size="xs" />
              </div>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Rider ID</dt>
                  <dd className="font-mono text-xs font-semibold text-main">{profile.id}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Vehicle</dt>
                  <dd className="font-semibold text-main">{profile.vehicle || 'Bike'}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Capacity</dt>
                  <dd className="font-semibold text-main">{profile.activeOrders ?? 0} active / {profile.capacity} max</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Total deliveries</dt>
                  <dd className="font-semibold text-main">{profile.totalDeliveries ?? 0}</dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-muted">Last location update</dt>
                  <dd className="text-right font-semibold text-main">
                    {profile.lastLocationUpdate ? `${timeAgo(profile.lastLocationUpdate)}` : 'Never'}
                    {profile.lastLocationUpdate && <span className="block text-[11px] font-normal text-muted">{formatDateTime(profile.lastLocationUpdate)}</span>}
                  </dd>
                </div>
              </dl>
              <p className="mt-4 rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-[11px] leading-5 text-muted">
                Capacity and account status are managed by Tomato administrators. Manage online availability and location sharing from your overview.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to="/rider" className="btn btn-secondary btn-sm">
                  Rider overview
                </Link>
                <Link to="/rider/offers" className="btn btn-secondary btn-sm">
                  Available offers
                </Link>
              </div>
            </section>
          )}

          {role === 'restaurant' && restaurant && (
            <section className="card p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-base font-bold text-main">Kitchen snapshot</h2>
                <StatusBadge status={restaurant.isAvailable ? 'Open' : 'Closed'} size="xs" />
              </div>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <dt className="inline-flex shrink-0 items-center gap-1.5 text-muted"><Store size={14} /> Kitchen</dt>
                  <dd className="text-right font-semibold text-main">{restaurant.name}</dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="inline-flex shrink-0 items-center gap-1.5 text-muted"><MapPin size={14} /> Address</dt>
                  <dd className="text-right text-xs leading-5 text-main">{restaurant.address}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Menu items</dt>
                  <dd className="font-semibold text-main">{(restaurant.menu || []).length}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Rating</dt>
                  <dd className="font-semibold text-main">{Number(restaurant.rating || 0) > 0 ? Number(restaurant.rating).toFixed(1) : 'New'}</dd>
                </div>
              </dl>
            </section>
          )}

          {role === 'customer' && (
            <section className="card p-5 sm:p-6">
              <h2 className="font-display text-base font-bold text-main">Quick links</h2>
              <div className="mt-3 grid gap-2">
                <Link to="/customer/orders" className="btn btn-secondary justify-between">
                  My orders <ArrowRight size={14} />
                </Link>
                <Link to="/customer/payments" className="btn btn-secondary justify-between">
                  Payment history <ArrowRight size={14} />
                </Link>
                <Link to="/customer/support" className="btn btn-secondary justify-between">
                  AI customer support <ArrowRight size={14} />
                </Link>
              </div>
            </section>
          )}
        </div>

        {/* FORMS */}
        <div className="space-y-5">
          <section className="card p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-tomato-50 text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300">
                <User size={19} />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold text-main">Personal information</h2>
                <p className="text-xs text-muted">Your name and phone number are visible on your orders where relevant.</p>
              </div>
            </div>
            <form onSubmit={saveInfo} noValidate className="mt-5 space-y-4">
              {infoError && (
                <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  <p className="leading-5">{infoError}</p>
                </div>
              )}
              <div>
                <label htmlFor="profile-name" className="label">Full name</label>
                <div className="relative">
                  <User size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    id="profile-name"
                    type="text"
                    value={info.name}
                    onChange={(event) => {
                      setInfo((current) => ({ ...current, name: event.target.value }))
                      if (infoErrors.name) setInfoErrors((current) => ({ ...current, name: undefined }))
                    }}
                    maxLength={80}
                    className={`input pl-10 ${infoErrors.name ? 'input-error' : ''}`}
                    aria-invalid={Boolean(infoErrors.name)}
                  />
                </div>
                {infoErrors.name && <p className="form-error">{infoErrors.name}</p>}
              </div>
              <div>
                <label htmlFor="profile-phone" className="label">
                  Phone <span className="font-normal normal-case text-muted">(optional)</span>
                </label>
                <div className="relative">
                  <Phone size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    id="profile-phone"
                    type="tel"
                    value={info.phone}
                    onChange={(event) => {
                      setInfo((current) => ({ ...current, phone: event.target.value }))
                      if (infoErrors.phone) setInfoErrors((current) => ({ ...current, phone: undefined }))
                    }}
                    placeholder="+91 98765 43210"
                    className={`input pl-10 ${infoErrors.phone ? 'input-error' : ''}`}
                    aria-invalid={Boolean(infoErrors.phone)}
                  />
                </div>
                {infoErrors.phone && <p className="form-error">{infoErrors.phone}</p>}
              </div>
              <div>
                <label htmlFor="profile-email" className="label">Email address</label>
                <div className="relative">
                  <Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input id="profile-email" type="email" value={user.email} readOnly disabled className="input pl-10 opacity-70" />
                </div>
                <p className="mt-1.5 text-[11px] text-muted">Email is your sign-in identity and cannot be changed here.</p>
              </div>
              <div className="flex justify-end">
                <button type="submit" disabled={savingInfo} className="btn btn-primary">
                  {savingInfo ? <Spinner size={15} /> : <Save size={15} />} {savingInfo ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </form>
          </section>

          {role === 'restaurant' && (
            <section className="card p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300">
                  <Store size={19} />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-main">Restaurant profile</h2>
                  <p className="text-xs text-muted">Customers see this information on your kitchen page and restaurant cards.</p>
                </div>
              </div>
              {restaurantLoading && !restaurant ? (
                <div className="mt-5 space-y-3">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <Skeleton key={index} className="h-11 w-full rounded-xl" />
                  ))}
                </div>
              ) : (
                <form onSubmit={saveRestaurant} noValidate className="mt-5 space-y-4">
                  {restaurantError && (
                    <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                      <AlertCircle size={16} className="mt-0.5 shrink-0" />
                      <p className="leading-5">{restaurantError}</p>
                    </div>
                  )}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="rest-name" className="label">Restaurant name</label>
                      <input id="rest-name" type="text" value={restaurantForm.name} onChange={setRField('name')} className={`input ${restaurantErrors.name ? 'input-error' : ''}`} maxLength={100} />
                      {restaurantErrors.name && <p className="form-error">{restaurantErrors.name}</p>}
                    </div>
                    <div>
                      <label htmlFor="rest-cuisine" className="label">Cuisine</label>
                      <input id="rest-cuisine" type="text" value={restaurantForm.cuisine} onChange={setRField('cuisine')} className="input" maxLength={60} placeholder="South Indian, Italian…" />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="rest-address" className="label">Address</label>
                    <textarea id="rest-address" rows={2} value={restaurantForm.address} onChange={setRField('address')} className={`input resize-none ${restaurantErrors.address ? 'input-error' : ''}`} maxLength={400} />
                    {restaurantErrors.address && <p className="form-error">{restaurantErrors.address}</p>}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="rest-prep" className="label">Prep time target (minutes)</label>
                      <input id="rest-prep" type="number" min="1" max="180" value={restaurantForm.prepTimeMinutes} onChange={setRField('prepTimeMinutes')} className={`input ${restaurantErrors.prepTimeMinutes ? 'input-error' : ''}`} />
                      {restaurantErrors.prepTimeMinutes && <p className="form-error">{restaurantErrors.prepTimeMinutes}</p>}
                    </div>
                    <div>
                      <label htmlFor="rest-fee" className="label">Delivery fee (₹)</label>
                      <input id="rest-fee" type="number" min="0" max="1000" step="0.01" value={restaurantForm.deliveryFee} onChange={setRField('deliveryFee')} className={`input ${restaurantErrors.deliveryFee ? 'input-error' : ''}`} />
                      {restaurantErrors.deliveryFee && <p className="form-error">{restaurantErrors.deliveryFee}</p>}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="rest-image" className="label">
                      Cover image URL <span className="font-normal normal-case text-muted">(optional)</span>
                    </label>
                    <input id="rest-image" type="url" value={restaurantForm.image} onChange={setRField('image')} className={`input ${restaurantErrors.image ? 'input-error' : ''}`} placeholder="https://images.example.com/kitchen.jpg" />
                    {restaurantErrors.image && <p className="form-error">{restaurantErrors.image}</p>}
                  </div>
                  <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-line bg-[var(--surface-2)] px-4 py-3.5">
                    <span>
                      <span className="block text-sm font-bold text-main">Accepting orders</span>
                      <span className="mt-0.5 block text-[11px] leading-5 text-muted">Turn off to close the kitchen temporarily. Customers can browse but cannot place new orders.</span>
                    </span>
                    <input type="checkbox" checked={restaurantForm.isAvailable} onChange={setRField('isAvailable')} className="h-5 w-5 shrink-0 accent-tomato-500" />
                  </label>
                  <div className="flex justify-end">
                    <button type="submit" disabled={savingRestaurant} className="btn btn-primary">
                      {savingRestaurant ? <Spinner size={15} /> : <Save size={15} />} {savingRestaurant ? 'Saving…' : 'Save restaurant profile'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          <section className="card p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-navy-50 text-navy-700 dark:bg-white/10 dark:text-white">
                <KeyRound size={19} />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold text-main">Change password</h2>
                <p className="text-xs text-muted">Use at least 8 characters with a letter and a number.</p>
              </div>
            </div>
            <form onSubmit={changePassword} noValidate className="mt-5 space-y-4">
              {pwdError && (
                <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  <p className="leading-5">{pwdError}</p>
                </div>
              )}
              <div>
                <label htmlFor="pwd-current" className="label">Current password</label>
                <div className="relative">
                  <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    id="pwd-current"
                    type="password"
                    autoComplete="current-password"
                    value={pwd.currentPassword}
                    onChange={(event) => {
                      setPwd((current) => ({ ...current, currentPassword: event.target.value }))
                      if (pwdErrors.currentPassword) setPwdErrors((current) => ({ ...current, currentPassword: undefined }))
                    }}
                    className={`input pl-10 ${pwdErrors.currentPassword ? 'input-error' : ''}`}
                    aria-invalid={Boolean(pwdErrors.currentPassword)}
                  />
                </div>
                {pwdErrors.currentPassword && <p className="form-error">{pwdErrors.currentPassword}</p>}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="pwd-new" className="label">New password</label>
                  <div className="relative">
                    <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                    <input
                      id="pwd-new"
                      type="password"
                      autoComplete="new-password"
                      value={pwd.newPassword}
                      onChange={(event) => {
                        setPwd((current) => ({ ...current, newPassword: event.target.value }))
                        if (pwdErrors.newPassword) setPwdErrors((current) => ({ ...current, newPassword: undefined }))
                      }}
                      className={`input pl-10 ${pwdErrors.newPassword ? 'input-error' : ''}`}
                      aria-invalid={Boolean(pwdErrors.newPassword)}
                    />
                  </div>
                  {pwdErrors.newPassword && <p className="form-error">{pwdErrors.newPassword}</p>}
                </div>
                <div>
                  <label htmlFor="pwd-confirm" className="label">Confirm new password</label>
                  <div className="relative">
                    <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                    <input
                      id="pwd-confirm"
                      type="password"
                      autoComplete="new-password"
                      value={pwd.confirmPassword}
                      onChange={(event) => {
                        setPwd((current) => ({ ...current, confirmPassword: event.target.value }))
                        if (pwdErrors.confirmPassword) setPwdErrors((current) => ({ ...current, confirmPassword: undefined }))
                      }}
                      className={`input pl-10 ${pwdErrors.confirmPassword ? 'input-error' : ''}`}
                      aria-invalid={Boolean(pwdErrors.confirmPassword)}
                    />
                  </div>
                  {pwdErrors.confirmPassword && <p className="form-error">{pwdErrors.confirmPassword}</p>}
                </div>
              </div>
              <div className="flex justify-end">
                <button type="submit" disabled={savingPwd} className="btn btn-primary">
                  {savingPwd ? <Spinner size={15} /> : <KeyRound size={15} />} {savingPwd ? 'Updating…' : 'Update password'}
                </button>
              </div>
            </form>
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-[11px] leading-5 text-muted">
              <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-500" />
              Passwords are hashed with bcryptjs on the server and never returned by the API. The session cookie stays valid after a password change.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
