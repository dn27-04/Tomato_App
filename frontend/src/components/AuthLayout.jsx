import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2 } from 'lucide-react'
import Logo from './Logo'
import ThemeToggle from './ThemeToggle'

const SIDE_IMAGE = 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1400&q=85'

export default function AuthLayout({ children }) {
  return (
    <div className="min-h-screen bg-[var(--bg)] lg:grid lg:grid-cols-[1.02fr_0.98fr]">
      <aside className="relative hidden overflow-hidden bg-navy-900 text-white lg:flex lg:flex-col lg:justify-between">
        <img src={SIDE_IMAGE} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30" />
        <div className="absolute inset-0 bg-gradient-to-b from-navy-950/90 via-navy-900/80 to-navy-950/95" />
        <div className="pointer-events-none absolute -right-20 top-20 h-80 w-80 rounded-full bg-tomato-500/30 blur-3xl" />
        <div className="relative z-10 flex h-full flex-col justify-between p-10 xl:p-14">
          <Logo light to="/" />
          <div className="max-w-lg">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white/90 backdrop-blur">
              <span className="h-1.5 w-1.5 rounded-full bg-tomato-400" />
              AI-powered food delivery platform
            </span>
            <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.1] tracking-tight xl:text-[2.9rem]">
              Smarter dispatch.
              <br />
              <span className="text-tomato-300">Fresher food.</span>
              <br />
              Happier customers.
            </h1>
            <p className="mt-5 max-w-md text-sm leading-7 text-slate-300">
              One workspace for customers, kitchens, riders and city operations — connected by real-time tracking and a dispatch engine that always finds the nearest available rider.
            </p>
            <ul className="mt-7 space-y-3 text-sm text-slate-200">
              {[
                'Nearest-rider offers expire automatically after 30 seconds',
                'Live rider movement with an honest, clearly marked ETA',
                'Payments verified by signed webhooks before acceptance',
              ].map((item) => (
                <li key={item} className="flex items-center gap-2.5">
                  <CheckCircle2 size={17} className="shrink-0 text-emerald-400" /> {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative z-10 flex flex-wrap gap-2 text-[11px] font-semibold text-white/70">
            {['Customer', 'Restaurant', 'Rider', 'Admin'].map((role) => (
              <span key={role} className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5">
                {role} workspace
              </span>
            ))}
          </div>
        </div>
      </aside>

      <main className="relative flex min-h-screen flex-col">
        <header className="flex items-center justify-between gap-3 px-5 py-5 sm:px-10">
          <div className="lg:hidden">
            <Logo to="/" />
          </div>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link to="/" className="btn btn-ghost btn-sm">
              <ArrowLeft size={15} /> Back to website
            </Link>
          </div>
        </header>
        <div className="flex flex-1 items-center justify-center px-5 py-6 sm:px-10">
          <div className="w-full max-w-[430px] animate-fade-up">{children}</div>
        </div>
        <footer className="px-5 py-5 text-center text-[11px] text-muted sm:px-10">
          © {new Date().getFullYear()} Tomato · Secure JWT sessions in httpOnly cookies
        </footer>
      </main>
    </div>
  )
}
