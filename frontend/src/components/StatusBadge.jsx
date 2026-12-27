import { titleCase } from '../utils/format'

const STYLES = {
  // Order statuses
  PLACED: 'bg-sky-50 text-sky-700 ring-sky-600/15 dark:bg-sky-500/12 dark:text-sky-300 dark:ring-sky-400/20',
  ACCEPTED: 'bg-violet-50 text-violet-700 ring-violet-600/15 dark:bg-violet-500/12 dark:text-violet-300 dark:ring-violet-400/20',
  READY: 'bg-amber-50 text-amber-700 ring-amber-600/15 dark:bg-amber-500/12 dark:text-amber-300 dark:ring-amber-400/20',
  PICKED_UP: 'bg-blue-50 text-blue-700 ring-blue-600/15 dark:bg-blue-500/12 dark:text-blue-300 dark:ring-blue-400/20',
  DELIVERED: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-500/12 dark:text-emerald-300 dark:ring-emerald-400/20',
  CANCELLED: 'bg-red-50 text-red-700 ring-red-600/15 dark:bg-red-500/12 dark:text-red-300 dark:ring-red-400/20',
  // Payment
  paid: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-500/12 dark:text-emerald-300 dark:ring-emerald-400/20',
  pending: 'bg-amber-50 text-amber-700 ring-amber-600/15 dark:bg-amber-500/12 dark:text-amber-300 dark:ring-amber-400/20',
  failed: 'bg-red-50 text-red-700 ring-red-600/15 dark:bg-red-500/12 dark:text-red-300 dark:ring-red-400/20',
  refunded: 'bg-slate-100 text-slate-700 ring-slate-600/15 dark:bg-slate-500/15 dark:text-slate-300 dark:ring-slate-400/20',
  // Offers
  accepted: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-500/12 dark:text-emerald-300 dark:ring-emerald-400/20',
  rejected: 'bg-slate-100 text-slate-600 ring-slate-600/15 dark:bg-slate-500/15 dark:text-slate-300 dark:ring-slate-400/20',
  expired: 'bg-slate-100 text-slate-600 ring-slate-600/15 dark:bg-slate-500/15 dark:text-slate-300 dark:ring-slate-400/20',
  // Rider effective status
  available: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-500/12 dark:text-emerald-300 dark:ring-emerald-400/20',
  busy: 'bg-amber-50 text-amber-700 ring-amber-600/15 dark:bg-amber-500/12 dark:text-amber-300 dark:ring-amber-400/20',
  offline: 'bg-slate-100 text-slate-600 ring-slate-600/15 dark:bg-slate-500/15 dark:text-slate-300 dark:ring-slate-400/20',
  online: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-500/12 dark:text-emerald-300 dark:ring-emerald-400/20',
  // Restaurant availability
  Open: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-500/12 dark:text-emerald-300 dark:ring-emerald-400/20',
  Closed: 'bg-red-50 text-red-700 ring-red-600/15 dark:bg-red-500/12 dark:text-red-300 dark:ring-red-400/20',
  // Dispatch
  idle: 'bg-slate-100 text-slate-600 ring-slate-600/15 dark:bg-slate-500/15 dark:text-slate-300 dark:ring-slate-400/20',
  waiting: 'bg-sky-50 text-sky-700 ring-sky-600/15 dark:bg-sky-500/12 dark:text-sky-300 dark:ring-sky-400/20',
  offered: 'bg-amber-50 text-amber-700 ring-amber-600/15 dark:bg-amber-500/12 dark:text-amber-300 dark:ring-amber-400/20',
  assigned: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-500/12 dark:text-emerald-300 dark:ring-emerald-400/20',
  exhausted: 'bg-red-50 text-red-700 ring-red-600/15 dark:bg-red-500/12 dark:text-red-300 dark:ring-red-400/20',
}

const LABELS = {
  PLACED: 'Placed',
  ACCEPTED: 'Preparing',
  READY: 'Ready',
  PICKED_UP: 'Picked up',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  PICKEDUP: 'Picked up',
}

export default function StatusBadge({ status, label, className = '', dot = true, size = 'sm' }) {
  const key = status ?? 'unknown'
  const style = STYLES[key] || 'bg-slate-100 text-slate-700 ring-slate-600/15 dark:bg-slate-500/15 dark:text-slate-300'
  const text = label || LABELS[key] || titleCase(String(key))
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold ring-1 ring-inset ${
        size === 'xs' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
      } ${style} ${className}`}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />}
      {text}
    </span>
  )
}
