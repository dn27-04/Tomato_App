import { ChevronLeft, ChevronRight } from 'lucide-react'

export default function Pagination({ page = 1, pages = 1, total, limit, onPageChange, className = '' }) {
  if (!total && total !== 0) return null
  const current = Math.min(Math.max(1, page), Math.max(1, pages))
  return (
    <div className={`mt-5 flex flex-col items-center justify-between gap-3 sm:flex-row ${className}`}>
      <p className="text-xs text-muted">
        {total === 0 ? 'No results' : `Showing ${(current - 1) * limit + 1}–${Math.min(current * limit, total)} of ${total}`}
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={current <= 1}
          onClick={() => onPageChange(current - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft size={15} /> Previous
        </button>
        <span className="px-2 text-xs font-semibold text-main">
          Page {current} of {Math.max(1, pages)}
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={current >= pages}
          onClick={() => onPageChange(current + 1)}
          aria-label="Next page"
        >
          Next <ChevronRight size={15} />
        </button>
      </div>
    </div>
  )
}
