import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { AlertCircle, ArrowRight, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react'
import AuthLayout from '../components/AuthLayout'
import { PageLoader, Spinner } from '../components/Loading'
import { useToast } from '../components/Toast'
import { useAuth } from '../hooks/useAuth'

export default function AdminLogin() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const { user, loading, adminLogin } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  if (loading) return <PageLoader label="Checking your session…" />
  if (user?.role === 'admin') return <Navigate to="/admin" replace />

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
      const data = await adminLogin(email.trim(), password)
      toast.success(`Welcome, ${data.user.name.split(' ')[0]}`)
      navigate('/admin', { replace: true })
    } catch (error) {
      if (error.code === 'ADMIN_ONLY') setFormError('This account is not an administrator. Use the standard login for customers, restaurants and riders.')
      else setFormError(error.message || 'Admin login failed. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <div className="mb-6">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-navy-900 px-3 py-1 text-[11px] font-bold text-white dark:bg-white/10">
          <ShieldCheck size={12} /> Restricted area
        </span>
        <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-main">Administrator sign in</h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          Access city-wide dispatch, rider operations, payments and AI operations. This entrance is only for Tomato administrators.
        </p>
      </div>

      <div className="card overflow-hidden">
        <div className="flex items-start gap-3 border-b border-line bg-[var(--surface-2)] px-5 py-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-navy-900 text-white dark:bg-tomato-500">
            <KeyRound size={20} />
          </span>
          <div>
            <h3 className="font-display text-base font-bold text-main">Admin credentials</h3>
            <p className="mt-0.5 text-xs leading-5 text-muted">
              The admin account is created by the backend seeder from environment variables. Passwords are never shown in this app.
            </p>
          </div>
        </div>

        <form onSubmit={onSubmit} noValidate className="space-y-4 p-5 sm:p-6">
          {formError && (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <p className="leading-5">{formError}</p>
            </div>
          )}

          <div>
            <label htmlFor="admin-email" className="label">Administrator email</label>
            <div className="relative">
              <Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                id="admin-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="admin@your-domain.com"
                className={`input pl-10 ${errors.email ? 'input-error' : ''}`}
                aria-invalid={Boolean(errors.email)}
              />
            </div>
            {errors.email && <p className="form-error">{errors.email}</p>}
          </div>

          <div>
            <label htmlFor="admin-password" className="label">Password</label>
            <div className="relative">
              <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter admin password"
                className={`input pl-10 pr-11 ${errors.password ? 'input-error' : ''}`}
                aria-invalid={Boolean(errors.password)}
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
            {errors.password && <p className="form-error">{errors.password}</p>}
          </div>

          <button type="submit" disabled={submitting} className="btn btn-primary btn-lg w-full">
            {submitting ? (
              <>
                <Spinner size={17} /> Verifying access…
              </>
            ) : (
              <>
                Enter admin console <ArrowRight size={17} />
              </>
            )}
          </button>

          <p className="rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-[11px] leading-5 text-muted">
            <Lock size={11} className="mr-1 inline" />
            Sessions are stored in secure httpOnly cookies. Change the development admin password before any production deployment.
          </p>
        </form>
      </div>

      <p className="mt-5 text-center text-sm text-muted">
        Not an administrator?{' '}
        <Link to="/login" className="font-bold text-tomato-600 hover:underline dark:text-tomato-300">
          Go to the standard login
        </Link>
      </p>
    </AuthLayout>
  )
}
