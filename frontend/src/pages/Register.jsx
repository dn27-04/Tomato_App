import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { AlertCircle, ArrowRight, Bike, Eye, EyeOff, Lock, Mail, Phone, Store, User } from 'lucide-react'
import AuthLayout from '../components/AuthLayout'
import { PageLoader, Spinner } from '../components/Loading'
import { useToast } from '../components/Toast'
import { useAuth } from '../hooks/useAuth'
import { roleHome } from '../utils/routes'

const ROLE_TABS = [
  { value: 'customer', label: 'Customer', icon: User, blurb: 'Order from local kitchens and track every delivery live.' },
  { value: 'restaurant', label: 'Restaurant', icon: Store, blurb: 'List your kitchen, manage the menu and accept paid orders.' },
  { value: 'rider', label: 'Rider', icon: Bike, blurb: 'Go online near the city centre and receive nearby delivery offers.' },
]

const VEHICLES = ['Bike', 'Scooter', 'Bicycle', 'Electric scooter', 'Car']

export default function Register() {
  const [searchParams] = useSearchParams()
  const initialRole = ROLE_TABS.some((tab) => tab.value === searchParams.get('role')) ? searchParams.get('role') : 'customer'
  const [role, setRole] = useState(initialRole)
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    restaurantName: '',
    restaurantAddress: '',
    cuisine: '',
    vehicle: 'Bike',
    capacity: '2',
  })
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const { user, loading, register } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const activeTab = ROLE_TABS.find((tab) => tab.value === role) || ROLE_TABS[0]

  if (loading) return <PageLoader label="Checking your session…" />
  if (user) return <Navigate to={roleHome(user.role)} replace />

  const setField = (key) => (event) => {
    setForm((current) => ({ ...current, [key]: event.target.value }))
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const selectRole = (value) => {
    setRole(value)
    setErrors({})
    setFormError('')
  }

  const validate = () => {
    const next = {}
    if (form.name.trim().length < 2) next.name = 'Name must be at least 2 characters'
    if (!form.email.trim()) next.email = 'Email is required'
    else if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = 'Enter a valid email address'
    if (form.phone.trim() && !/^[+\d][\d\s-]{6,18}$/.test(form.phone.trim())) next.phone = 'Enter a valid phone number'
    if (form.password.length < 8) next.password = 'Password must be at least 8 characters'
    else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) next.password = 'Use at least one letter and one number'
    if (form.confirmPassword !== form.password) next.confirmPassword = 'Passwords do not match'
    if (role === 'restaurant') {
      if (form.restaurantName.trim().length < 2) next.restaurantName = 'Restaurant name is required'
      if (form.restaurantAddress.trim().length < 5) next.restaurantAddress = 'Enter the full restaurant address'
    }
    if (role === 'rider') {
      const capacity = Number(form.capacity)
      if (!Number.isInteger(capacity) || capacity < 1 || capacity > 20) next.capacity = 'Capacity must be between 1 and 20'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const onSubmit = async (event) => {
    event.preventDefault()
    setFormError('')
    if (!validate()) return
    setSubmitting(true)
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        role,
        phone: form.phone.trim(),
      }
      if (role === 'restaurant') {
        payload.restaurantName = form.restaurantName.trim()
        payload.restaurantAddress = form.restaurantAddress.trim()
        payload.cuisine = form.cuisine.trim() || 'Multi-cuisine'
      }
      if (role === 'rider') {
        payload.vehicle = form.vehicle
        payload.capacity = Number(form.capacity)
      }
      const data = await register(payload)
      toast.success(data.user.role === 'restaurant' ? 'Kitchen account created. Add your menu next.' : 'Welcome to Tomato!')
      navigate(roleHome(data.user.role), { replace: true })
    } catch (error) {
      if (error.code === 'EMAIL_EXISTS') {
        setErrors((current) => ({ ...current, email: 'An account with this email already exists' }))
      }
      setFormError(error.message || 'Registration failed. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <div className="mb-5">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-tomato-50 px-3 py-1 text-[11px] font-bold text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300">
          <User size={12} /> Create your account
        </span>
        <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-main">Join Tomato today</h2>
        <p className="mt-2 text-sm leading-6 text-muted">Choose how you want to use the platform. You can only create customer, restaurant or rider accounts.</p>
      </div>

      <div role="tablist" aria-label="Choose account type" className="mb-4 grid grid-cols-3 gap-1.5 rounded-2xl border border-line bg-[var(--surface-2)] p-1.5">
        {ROLE_TABS.map((tab) => {
          const Icon = tab.icon
          const selected = role === tab.value
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => selectRole(tab.value)}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-bold transition-all ${
                selected ? 'bg-[var(--surface)] text-tomato-600 shadow-card dark:text-tomato-300' : 'text-muted hover:text-main'
              }`}
            >
              <Icon size={15} /> {tab.label}
            </button>
          )
        })}
      </div>

      <div className="card p-5 sm:p-6">
        <div className="mb-5 flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-tomato-50 text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300">
            <activeTab.icon size={19} />
          </span>
          <div>
            <h3 className="font-display text-base font-bold text-main">{activeTab.label} account</h3>
            <p className="mt-0.5 text-xs leading-5 text-muted">{activeTab.blurb}</p>
          </div>
        </div>

        {formError && (
          <div role="alert" className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <p className="leading-5">{formError}</p>
          </div>
        )}

        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className={role === 'customer' ? 'sm:col-span-2' : ''}>
              <label htmlFor="reg-name" className="label">Full name</label>
              <div className="relative">
                <User size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  id="reg-name"
                  type="text"
                  autoComplete="name"
                  value={form.name}
                  onChange={setField('name')}
                  placeholder={role === 'restaurant' ? 'Owner name' : 'Your name'}
                  className={`input pl-10 ${errors.name ? 'input-error' : ''}`}
                  aria-invalid={Boolean(errors.name)}
                />
              </div>
              {errors.name && <p className="form-error">{errors.name}</p>}
            </div>

            <div>
              <label htmlFor="reg-phone" className="label">
                Phone <span className="font-normal normal-case text-muted">(optional)</span>
              </label>
              <div className="relative">
                <Phone size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  id="reg-phone"
                  type="tel"
                  autoComplete="tel"
                  value={form.phone}
                  onChange={setField('phone')}
                  placeholder="+91 98765 43210"
                  className={`input pl-10 ${errors.phone ? 'input-error' : ''}`}
                  aria-invalid={Boolean(errors.phone)}
                />
              </div>
              {errors.phone && <p className="form-error">{errors.phone}</p>}
            </div>
          </div>

          <div>
            <label htmlFor="reg-email" className="label">Email address</label>
            <div className="relative">
              <Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={setField('email')}
                placeholder="you@example.com"
                className={`input pl-10 ${errors.email ? 'input-error' : ''}`}
                aria-invalid={Boolean(errors.email)}
              />
            </div>
            {errors.email && <p className="form-error">{errors.email}</p>}
          </div>

          {role === 'restaurant' && (
            <div className="space-y-4 rounded-2xl border border-line bg-[var(--surface-2)] p-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Kitchen details</p>
              <div>
                <label htmlFor="reg-restaurant" className="label">Restaurant name</label>
                <div className="relative">
                  <Store size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    id="reg-restaurant"
                    type="text"
                    value={form.restaurantName}
                    onChange={setField('restaurantName')}
                    placeholder="e.g. Annapoorna Kitchen"
                    className={`input pl-10 ${errors.restaurantName ? 'input-error' : ''}`}
                    aria-invalid={Boolean(errors.restaurantName)}
                  />
                </div>
                {errors.restaurantName && <p className="form-error">{errors.restaurantName}</p>}
              </div>
              <div>
                <label htmlFor="reg-address" className="label">Restaurant address</label>
                <textarea
                  id="reg-address"
                  rows={2}
                  value={form.restaurantAddress}
                  onChange={setField('restaurantAddress')}
                  placeholder="Street, area, city"
                  className={`input resize-none ${errors.restaurantAddress ? 'input-error' : ''}`}
                  aria-invalid={Boolean(errors.restaurantAddress)}
                />
                {errors.restaurantAddress && <p className="form-error">{errors.restaurantAddress}</p>}
              </div>
              <div>
                <label htmlFor="reg-cuisine" className="label">Cuisine <span className="font-normal normal-case text-muted">(optional)</span></label>
                <input
                  id="reg-cuisine"
                  type="text"
                  value={form.cuisine}
                  onChange={setField('cuisine')}
                  placeholder="South Indian, Italian, Biryani…"
                  className="input"
                />
              </div>
              <p className="text-[11px] leading-5 text-muted">
                Your kitchen starts at the Coimbatore city centre coordinates so customers nearby can find it. You can refine your location from your profile later.
              </p>
            </div>
          )}

          {role === 'rider' && (
            <div className="grid gap-4 rounded-2xl border border-line bg-[var(--surface-2)] p-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Rider details</p>
              </div>
              <div>
                <label htmlFor="reg-vehicle" className="label">Vehicle</label>
                <select id="reg-vehicle" value={form.vehicle} onChange={setField('vehicle')} className="input">
                  {VEHICLES.map((vehicle) => (
                    <option key={vehicle} value={vehicle}>
                      {vehicle}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="reg-capacity" className="label">Delivery capacity</label>
                <input
                  id="reg-capacity"
                  type="number"
                  min="1"
                  max="20"
                  value={form.capacity}
                  onChange={setField('capacity')}
                  className={`input ${errors.capacity ? 'input-error' : ''}`}
                  aria-invalid={Boolean(errors.capacity)}
                />
                {errors.capacity && <p className="form-error">{errors.capacity}</p>}
              </div>
              <p className="text-[11px] leading-5 text-muted sm:col-span-2">
                You start offline. Go to your dashboard, tap online and allow location access to receive offers near you.
              </p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="reg-password" className="label">Password</label>
              <div className="relative">
                <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={setField('password')}
                  placeholder="8+ characters"
                  className={`input pl-10 pr-10 ${errors.password ? 'input-error' : ''}`}
                  aria-invalid={Boolean(errors.password)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted transition hover:text-main"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {errors.password ? (
                <p className="form-error">{errors.password}</p>
              ) : (
                <p className="mt-1.5 text-[11px] text-muted">At least 8 characters with a letter and a number.</p>
              )}
            </div>
            <div>
              <label htmlFor="reg-confirm" className="label">Confirm password</label>
              <div className="relative">
                <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  id="reg-confirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={form.confirmPassword}
                  onChange={setField('confirmPassword')}
                  placeholder="Repeat password"
                  className={`input pl-10 ${errors.confirmPassword ? 'input-error' : ''}`}
                  aria-invalid={Boolean(errors.confirmPassword)}
                />
              </div>
              {errors.confirmPassword && <p className="form-error">{errors.confirmPassword}</p>}
            </div>
          </div>

          <button type="submit" disabled={submitting} className="btn btn-primary btn-lg w-full">
            {submitting ? (
              <>
                <Spinner size={17} /> Creating your account…
              </>
            ) : (
              <>
                Create {activeTab.label.toLowerCase()} account <ArrowRight size={17} />
              </>
            )}
          </button>
        </form>
      </div>

      <p className="mt-5 text-center text-sm text-muted">
        Already have an account?{' '}
        <Link to={`/login?role=${role}`} className="font-bold text-tomato-600 hover:underline dark:text-tomato-300">
          Sign in instead
        </Link>
      </p>
    </AuthLayout>
  )
}
