import { Link } from 'react-router-dom'

export default function Logo({ to = '/', light = false, compact = false, className = '' }) {
  return (
    <Link to={to} className={`group inline-flex items-center gap-2.5 ${className}`} aria-label="Tomato home">
      <span className="relative grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-[14px] bg-gradient-to-br from-tomato-500 to-tomato-700 shadow-glow transition-transform duration-300 group-hover:-rotate-6">
        <span className="absolute -right-1 -top-1 h-4 w-4 rounded-full bg-white/15" />
        <svg viewBox="0 0 32 32" className="relative h-6 w-6" fill="none" aria-hidden="true">
          <path d="M16 10.5c6 0 9.5 3.9 9.5 8.6C25.5 24.7 21.4 28 16 28s-9.5-3.3-9.5-8.9c0-4.7 3.5-8.6 9.5-8.6Z" fill="#fff" />
          <path d="M16 11.2c-1.1-2.6-3.3-4-5.7-4.2.5 2 1.9 3.6 4 4.5M16 11.2c1.1-2.6 3.3-4 5.7-4.2-.5 2-1.9 3.6-4 4.5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M16 7.3V4.2" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
          <path d="M11.4 17.3c.7-1.3 1.9-2 3.2-2.2" stroke="#E53935" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </span>
      {!compact && (
        <span className={`font-display text-[1.35rem] font-extrabold tracking-[-0.04em] ${light ? 'text-white' : 'text-main'}`}>
          Tomato<span className="text-tomato-500">.</span>
        </span>
      )}
    </Link>
  )
}
