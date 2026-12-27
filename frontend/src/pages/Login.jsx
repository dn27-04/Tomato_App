import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { AlertCircle, ArrowRight, Bike, Eye, EyeOff, Lock, Mail, ShieldCheck, Sparkles, Store, User } from 'lucide-react'
import AuthLayout from '../components/AuthLayout'
import { Spinner, PageLoader } from '../components/Loading'
import { useToast } from '../components/Toast'
import { useAuth } from '../hooks/useAuth'
import { roleHome } from '../utils/routes'

const ROLE_TABS = [
  { value: 'customer', label: 'Customer', icon: User, blurb: 'Order food, track riders and chat with AI support.' },
  { value: 'restaurant', label: 'Restaurant', icon: Store, blurb: 'Manage the kitchen, menu and incoming orders.' },
  { value: 'rider', label: 'Rider', icon: Bike, blurb: 'Go online, accept nearby offers and deliver.' },
]

const DEMO = {
  customer: { email: 'customer@tomato.com', password: 'Customer@12345' },
  restaurant: { email: 'restaurant@tomato.com', password: 'Restaurant@12345' },
  rider: { email: 'rider@tomato.com', password: 'Rider@12345' },
}

function safeNext(value) {
  if (!value) return ''
  return value.startsWith('/') && !value.startsWith('//') ? value : ''
}

export default function Login() {
  const [searchParams] = useSearchParams()
  const initialRole = ROLE_TABS.some((tab) => tab.value === searchParams.get('role')) ? searchParams.get('role') : 'customer'
  const [role, setRole] = useState(initialRole)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const { user, loading, login } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const nextPath = safeNext(searchParams.get('next'))
  const activeTab = ROLE_TABS.find((tab) => tab.value === role) || ROLE_TABS[0]

  if (loading) return <PageLoader label="Checking your session…" />
  if (user) return <Navigate to={nextPath || roleHome(user.role)} replace />

  const selectRole = (value) => {
    setRole(value)
    setErrors({})
    setFormError('')
  }

  const validate = () => {
    const next = {}
    if (!email.trim()) next.email = 'Email is required'
    else if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = 'Enter a valid email address'
    if (!password) next.password = 'Password is required'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const onSubmit = async (event) => {
    event.preventDefault()
    setFormError('')
    if (!validate()) return
    setSubmitting(true)
    try {
      const data = await login(email.trim(), password, role)
      toast.success(`Welcome back, ${data.user.name.split(' ')[0]}!`)
      navigate(nextPath || roleHome(data.user.role), { replace: true })
    } catch (error) {
      if (error.code === 'ADMIN_USE_ADMIN_LOGIN') {
        setFormError('This is an administrator account. Please use the dedicated admin login page.')
      } else if (error.code === 'ROLE_MISMATCH') {
        setFormError(`${error.message}. Choose the matching role tab above.`)
      } else {
        setFormError(error.message || 'Login failed. Please try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const fillDemo = () => {
    const demo = DEMO[role]
    setEmail(demo.email)
    setPassword(demo.password)
    setErrors({})
    setFormError('')
  }

  return (
    <AuthLayout>
      <div className="mb-6">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-tomato-50 px-3 py-1 text-[11px] font-bold text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300">
          <Lock size={12} /> Secure sign in
        </span>
        <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-main">Welcome back to Tomato</h2>
        <p className="mt-2 text-sm leading-6 text-muted">Pick your workspace and sign in to continue.</p>
      </div>

      <div role="tablist" aria-label="Choose account type" className="mb-5 grid grid-cols-3 gap-1.5 rounded-2xl border border-line bg-[var(--surface-2)] p-1.5">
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
                selected
                  ? 'bg-[var(--surface)] text-tomato-600 shadow-card dark:text-tomato-300'
                  : 'text-muted hover:text-main'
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
            <h3 className="font-display text-base font-bold text-main">{activeTab.label} login</h3>
            <p className="mt-0.5 text-xs leading-5 text-muted">{activeTab.blurb}</p>
          </div>
        </div>

        {formError && (
          <div role="alert" className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <div>
              <p className="leading-5">{formError}</p>
              {formError.includes('administrator account') && (
                <Link to="/admin/login" className="mt-1 inline-flex font-bold underline underline-offset-2">
                  Go to admin login
                </Link>
              )}
            </div>
          </div>
        )}

        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="login-email" className="label">Email address</label>
            <div className="relative">
              <Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className={`input pl-10 ${errors.email ? 'input-error' : ''}`}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'login-email-error' : undefined}
              />
            </div>
            {errors.email && <p id="login-email-error" className="form-error">{errors.email}</p>}
          </div>

          <div>
            <label htmlFor="login-password" className="label">Password</label>
            <div className="relative">
              <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                className={`input pl-10 pr-11 ${errors.password ? 'input-error' : ''}`}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'login-password-error' : undefined}
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted transition hover:text-main"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            {errors.password && <p id="login-password-error" className="form-error">{errors.password}</p>}
          </div>

          <button type="submit" disabled={submitting} className="btn btn-primary btn-lg w-full">
            {submitting ? (
              <>
                <Spinner size={17} /> Signing in…
              </>
            ) : (
              <>
                Sign in as {activeTab.label} <ArrowRight size={17} />
              </>
            )}
          </button>
        </form>

        <div className="mt-5 rounded-2xl border border-dashed border-line bg-[var(--surface-2)] p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-bold text-main">
                <Sparkles size={13} className="text-tomato-500" /> Demo {activeTab.label.toLowerCase()} account
              </p>
              <p className="mt-1 truncate font-mono text-[11px] text-muted">{DEMO[role].email}</p>
              <p className="truncate font-mono text-[11px] text-muted">{DEMO[role].password}</p>
            </div>
            <button type="button" onClick={fillDemo} className="btn btn-secondary btn-sm shrink-0">
              Fill details
            </button>
          </div>
          <p className="mt-2 text-[10px] leading-4 text-muted">
            Seeded for local evaluation with <code className="font-mono">npm run seed:demo</code>.
          </p>
        </div>
      </div>

      <div className="mt-5 space-y-2 text-center text-sm text-muted">
        <p>
          New to Tomato?{' '}
          <Link to={`/register?role=${role}`} className="font-bold text-tomato-600 hover:underline dark:text-tomato-300">
            Create a {role} account
          </Link>
        </p>
        <p className="text-xs">
          <Link to="/admin/login" className="inline-flex items-center gap-1.5 font-semibold text-muted transition hover:text-tomato-500">
            <ShieldCheck size={13} /> Administrator? Use the admin login
          </Link>
        </p>
      </div>
    </AuthLayout>
  )
}
