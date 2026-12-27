import { useCallback, useContext, useMemo, useRef, useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { ToastContext } from '../context/ToastContext'

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
}

const STYLES = {
  success: 'border-emerald-200 bg-white text-navy-900 dark:border-emerald-500/30 dark:bg-navy-900 dark:text-slate-100',
  error: 'border-red-200 bg-white text-navy-900 dark:border-red-500/30 dark:bg-navy-900 dark:text-slate-100',
  warning: 'border-amber-200 bg-white text-navy-900 dark:border-amber-500/30 dark:bg-navy-900 dark:text-slate-100',
  info: 'border-sky-200 bg-white text-navy-900 dark:border-sky-500/30 dark:bg-navy-900 dark:text-slate-100',
}

const ICON_STYLES = {
  success: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
  error: 'bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400',
  warning: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400',
  info: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400',
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const counter = useRef(0)

  const remove = useCallback((id) => {
    setToasts((current) => current.filter((item) => item.id !== id))
  }, [])

  const push = useCallback(
    (type, message, options = {}) => {
      if (!message) return
      counter.current += 1
      const id = counter.current
      setToasts((current) => [...current.slice(-4), { id, type, message }])
      window.setTimeout(() => remove(id), options.duration || 4600)
    },
    [remove],
  )

  const toast = useMemo(
    () => ({
      success: (message, options) => push('success', message, options),
      error: (message, options) => push('error', message, { duration: 5500, ...options }),
      warning: (message, options) => push('warning', message, options),
      info: (message, options) => push('info', message, options),
    }),
    [push],
  )

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed right-4 top-4 z-[200] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2.5"
      >
        {toasts.map((item) => {
          const Icon = ICONS[item.type] || Info
          return (
            <div
              key={item.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-3 rounded-2xl border px-4 py-3 shadow-lift animate-slide-in ${STYLES[item.type] || STYLES.info}`}
            >
              <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg ${ICON_STYLES[item.type] || ICON_STYLES.info}`}>
                <Icon size={16} />
              </span>
              <p className="flex-1 pt-0.5 text-sm font-medium leading-5">{item.message}</p>
              <button
                type="button"
                onClick={() => remove(item.id)}
                className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used inside ToastProvider')
  return context
}

export default ToastProvider
