import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { Skeleton } from './Loading'

const ACCENTS = {
  red: 'bg-tomato-50 text-tomato-600 dark:bg-tomato-500/12 dark:text-tomato-300',
  navy: 'bg-navy-50 text-navy-700 dark:bg-navy-500/20 dark:text-navy-100',
  green: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/12 dark:text-emerald-400',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/12 dark:text-amber-400',
  blue: 'bg-sky-50 text-sky-600 dark:bg-sky-500/12 dark:text-sky-400',
  slate: 'bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300',
  violet: 'bg-violet-50 text-violet-600 dark:bg-violet-500/12 dark:text-violet-400',
}

export default function StatCard({ title, value, icon: Icon, hint, accent = 'red', trend, loading = false, className = '' }) {
  if (loading) {
    return (
      <div className={`card p-5 ${className}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 space-y-3">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-2.5 w-28" />
          </div>
          <Skeleton className="h-11 w-11 rounded-xl" />
        </div>
      </div>
    )
  }
  return (
    <div className={`card card-hover p-5 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.09em] text-muted">{title}</p>
          <p className="mt-2 font-display text-[1.65rem] font-extrabold leading-none tracking-tight text-main">{value}</p>
          {(hint || trend) && (
            <div className="mt-2.5 flex items-center gap-1.5 text-xs text-muted">
              {trend && (
                <span
                  className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    trend.direction === 'down'
                      ? 'bg-red-50 text-red-600 dark:bg-red-500/15 dark:text-red-400'
                      : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400'
                  }`}
                >
                  {trend.direction === 'down' ? <ArrowDownRight size={11} /> : <ArrowUpRight size={11} />}
                  {trend.label}
                </span>
              )}
              {hint && <span className="truncate">{hint}</span>}
            </div>
          )}
        </div>
        {Icon && (
          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${ACCENTS[accent] || ACCENTS.red}`}>
            <Icon size={20} strokeWidth={2} />
          </span>
        )}
      </div>
    </div>
  )
}
