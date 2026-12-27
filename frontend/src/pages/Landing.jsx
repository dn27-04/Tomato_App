import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  BarChart3,
  Bike,
  Bot,
  Check,
  CheckCircle2,
  Clock3,
  CreditCard,
  Fingerprint,
  Gauge,
  Layers,
  LockKeyhole,
  MapPin,
  Navigation,
  PackageCheck,
  Radar,
  Route,
  ShieldCheck,
  Sparkles,
  Star,
  Store,
  Timer,
  TrendingUp,
  Users,
  Utensils,
  Wallet,
  Zap,
} from 'lucide-react'
import Navbar from '../components/Navbar'
import Logo from '../components/Logo'
import Map from '../components/Map'
import { Skeleton } from '../components/Loading'
import authService from '../services/authService'
import { API_BASE_URL } from '../services/api'
import { formatNumber, formatTime } from '../utils/format'

const FOOD = {
  burger: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=1000&q=85',
  bowl: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=85',
  pizza: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=700&q=85',
  dosa: 'https://images.unsplash.com/photo-1630383249896-424e482df921?auto=format&fit=crop&w=700&q=85',
}

const FEATURES = [
  {
    icon: Radar,
    title: 'Intelligent rider dispatch',
    text: 'When a kitchen marks an order READY, a background worker offers it to the nearest eligible rider first. Capacity, expiry and one-order-one-rider rules are enforced in MongoDB.',
    tone: 'bg-tomato-50 text-tomato-600 dark:bg-tomato-500/12 dark:text-tomato-300',
  },
  {
    icon: Navigation,
    title: 'Real-time order tracking',
    text: 'Riders send a location ping every 5 seconds. Customers watch live rider movement, the delivery route and an ETA that is always labelled as an estimate.',
    tone: 'bg-sky-50 text-sky-600 dark:bg-sky-500/12 dark:text-sky-300',
  },
  {
    icon: ShieldCheck,
    title: 'Secure signed payments',
    text: 'Every payment event is verified with HMAC-SHA256 over the raw request body. Stale timestamps, forged signatures and replayed event IDs are rejected.',
    tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/12 dark:text-emerald-300',
  },
  {
    icon: Sparkles,
    title: 'Gemini AI customer support',
    text: 'Support answers come from real application tools: order status, rider location, timeline and ETA. Gemini never guesses a status, a rider location or a delivery time.',
    tone: 'bg-violet-50 text-violet-600 dark:bg-violet-500/12 dark:text-violet-300',
  },
  {
    icon: Layers,
    title: 'Four role-based workspaces',
    text: 'Customers order and track. Restaurants manage menus and kitchens. Riders accept offers and deliver. Admins monitor dispatch, payments and every account.',
    tone: 'bg-amber-50 text-amber-600 dark:bg-amber-500/12 dark:text-amber-300',
  },
  {
    icon: Gauge,
    title: 'Built for concurrent orders',
    text: 'BullMQ workers, atomic conditional updates, a geospatial rider index and a unique open-offer constraint keep dispatch correct under load.',
    tone: 'bg-navy-50 text-navy-700 dark:bg-navy-500/20 dark:text-navy-100',
  },
]

const STEPS = [
  { icon: Utensils, title: 'Choose your food', text: 'Browse nearby kitchens, explore real menus and build your cart.' },
  { icon: CreditCard, title: 'Pay securely', text: 'A signed provider webhook confirms payment before the kitchen accepts the order.' },
  { icon: Store, title: 'The kitchen gets cooking', text: 'The restaurant sees the paid order instantly and marks it READY when packed.' },
  { icon: Bike, title: 'AI finds the nearest rider', text: 'A queued dispatch job offers the order to the closest rider, then you track every move live.' },
]

const STAT_META = [
  { key: 'deliveredOrders', label: 'Orders delivered', icon: PackageCheck, format: formatNumber },
  { key: 'partnerRestaurants', label: 'Restaurant partners', icon: Store, format: formatNumber },
  { key: 'activeRiders', label: 'Riders online now', icon: Bike, format: formatNumber },
  { key: 'customers', label: 'Registered customers', icon: Users, format: formatNumber },
  {
    key: 'averageDeliveryTimeMinutes',
    label: 'Avg. delivery time',
    icon: Clock3,
    format: (value) => (value === null || value === undefined ? '—' : `${value} min`),
  },
]

const PREVIEW_ROUTE = [
  { lat: 9.9252, lng: 78.1198 },
  { lat: 9.9271, lng: 78.122 },
  { lat: 9.9288, lng: 78.1238 },
  { lat: 9.9302, lng: 78.1262 },
]

function SectionHeading({ eyebrow, title, text, center = false }) {
  return (
    <div className={`${center ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl'}`}>
      <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-tomato-500">{eyebrow}</p>
      <h2 className="font-display text-3xl font-extrabold leading-tight tracking-tight text-main sm:text-4xl">{title}</h2>
      {text && <p className="mt-4 text-base leading-7 text-muted">{text}</p>}
    </div>
  )
}

export default function Landing() {
  const [stats, setStats] = useState(null)
  const [statsError, setStatsError] = useState(false)
  const [statsLoading, setStatsLoading] = useState(true)

  useEffect(() => {
    let active = true
    authService
      .publicStats()
      .then((data) => {
        if (active) setStats(data.stats)
      })
      .catch(() => {
        if (active) setStatsError(true)
      })
      .finally(() => {
        if (active) setStatsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const docsHref = `${API_BASE_URL || ''}/docs`

  return (
    <div className="overflow-x-hidden bg-[var(--bg)] text-main">
      <Navbar />

      {/* HERO */}
      <section id="home" className="relative overflow-hidden pb-16 pt-28 sm:pb-24 sm:pt-36">
        <div className="hero-grid pointer-events-none absolute inset-0 -z-10" />
        <div className="pointer-events-none absolute -left-32 top-16 -z-10 h-96 w-96 rounded-full bg-tomato-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -right-24 top-40 -z-10 h-[28rem] w-[28rem] rounded-full bg-amber-400/10 blur-3xl" />
        <div className="mx-auto grid max-w-7xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:px-8">
          <div className="animate-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full border border-tomato-200/70 bg-white/80 px-3.5 py-1.5 text-xs font-bold text-tomato-600 shadow-sm backdrop-blur dark:border-tomato-500/25 dark:bg-tomato-500/10 dark:text-tomato-300">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-tomato-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-tomato-500" />
              </span>
              AI dispatch · Live tracking · Signed payments
            </span>
            <h1 className="mt-6 font-display text-[2.65rem] font-extrabold leading-[1.05] tracking-[-0.035em] text-main sm:text-6xl xl:text-[4.15rem]">
              Food Delivery,
              <br />
              <span className="gradient-text">Smarter and Faster.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-muted sm:text-lg sm:leading-8">
              Experience intelligent food delivery powered by AI-driven dispatch, real-time rider tracking, and seamless order management.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to="/register?role=customer" className="btn btn-primary btn-lg">
                Order Now <ArrowRight size={18} />
              </Link>
              <a href="#features" className="btn btn-secondary btn-lg">
                Explore Platform <Layers size={18} />
              </a>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-muted">
              {['Nearest-rider dispatch', '30-second offers', 'Gemini support grounded in orders'].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-emerald-500" /> {item}
                </span>
              ))}
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[520px] animate-fade-up [animation-delay:120ms]">
            <div className="absolute -inset-4 -z-10 rounded-[2.5rem] bg-gradient-to-br from-tomato-500/20 via-amber-300/10 to-transparent blur-2xl" />
            <div className="relative overflow-hidden rounded-[2rem] border border-white/60 bg-navy-900 shadow-lift dark:border-white/10">
              <img
                src={FOOD.burger}
                alt="A signature burger from a Tomato restaurant partner"
                className="h-[420px] w-full object-cover sm:h-[500px]"
                loading="eager"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-navy-950/85 via-navy-950/10 to-transparent" />
              <div className="absolute left-5 top-5 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-bold text-navy-900 shadow-sm">
                <Star size={13} className="fill-amber-400 text-amber-400" /> Top-rated kitchens near you
              </div>
              <div className="absolute inset-x-5 bottom-5 text-white">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/65">Tonight&apos;s pick</p>
                    <p className="mt-1 font-display text-2xl font-extrabold">Signature Burger</p>
                    <p className="mt-1 text-xs text-white/70">Fresh from a nearby Tomato kitchen</p>
                  </div>
                  <span className="rounded-xl bg-white/15 px-3 py-2 font-display text-lg font-bold backdrop-blur">₹249</span>
                </div>
              </div>
            </div>

            <div className="absolute -left-2 top-[42%] hidden w-[210px] animate-float rounded-2xl border border-white/70 bg-white/95 p-3.5 shadow-lift backdrop-blur sm:block dark:border-white/10 dark:bg-navy-900/95">
              <div className="flex items-center gap-2.5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-tomato-500 text-white">
                  <Bike size={19} />
                </span>
                <div>
                  <p className="text-xs font-bold text-navy-900 dark:text-white">Nearest rider offered</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">Queued by the dispatch worker</p>
                </div>
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                <div className="h-full w-[72%] rounded-full bg-gradient-to-r from-tomato-500 to-amber-400" />
              </div>
            </div>

            <div className="absolute -bottom-5 -right-2 hidden w-[230px] rounded-2xl border border-white/70 bg-white/95 p-3.5 shadow-lift backdrop-blur sm:block dark:border-white/10 dark:bg-navy-900/95">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-navy-900 dark:text-white">Live tracking</p>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Updating
                </span>
              </div>
              <div className="mt-3 flex items-center gap-2">
                {[Store, Bike, MapPin].map((Icon, index) => (
                  <div key={index} className="flex flex-1 items-center gap-2">
                    <span className={`grid h-8 w-8 place-items-center rounded-lg ${index === 1 ? 'bg-tomato-500 text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-200'}`}>
                      <Icon size={15} />
                    </span>
                    {index < 2 && <span className="h-0.5 flex-1 rounded-full bg-gradient-to-r from-tomato-400 to-slate-200 dark:to-white/15" />}
                  </div>
                ))}
              </div>
              <p className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-400">Kitchen → rider → your door</p>
            </div>
          </div>
        </div>
      </section>

      {/* REAL PLATFORM STATS */}
      <section className="relative z-10 -mt-4 pb-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="card overflow-hidden p-5 sm:p-7">
            <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-tomato-500">Live from the platform</p>
                <h3 className="mt-1 font-display text-lg font-bold text-main">Real numbers from the Tomato database</h3>
              </div>
              <p className="text-[11px] text-muted">
                {stats?.updatedAt ? `Updated ${formatTime(stats.updatedAt)} IST · ${stats.city || 'Coimbatore'}` : 'No estimated or invented statistics'}
              </p>
            </div>
            {statsError ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                Live platform statistics are unavailable right now. The API may be starting up.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {STAT_META.map((item) => {
                  const Icon = item.icon
                  return (
                    <div key={item.key} className="rounded-2xl bg-[var(--surface-2)] p-4">
                      <span className="mb-3 inline-grid h-9 w-9 place-items-center rounded-xl bg-[var(--surface)] text-tomato-500 shadow-sm">
                        <Icon size={17} />
                      </span>
                      {statsLoading ? (
                        <>
                          <Skeleton className="h-7 w-20" />
                          <Skeleton className="mt-2 h-3 w-24" />
                        </>
                      ) : (
                        <>
                          <p className="font-display text-2xl font-extrabold tracking-tight text-main">{item.format(stats?.[item.key])}</p>
                          <p className="mt-1 text-xs font-medium text-muted">{item.label}</p>
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="scroll-mt-24 py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            center
            eyebrow="Platform features"
            title="Everything a modern delivery platform needs."
            text="Tomato joins the customer storefront, restaurant kitchen, rider app and admin control room with one reliable dispatch engine underneath."
          />
          <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => {
              const Icon = feature.icon
              return (
                <article key={feature.title} className="card card-hover p-6">
                  <span className={`inline-grid h-12 w-12 place-items-center rounded-2xl ${feature.tone}`}>
                    <Icon size={22} />
                  </span>
                  <h3 className="mt-5 font-display text-lg font-bold text-main">{feature.title}</h3>
                  <p className="mt-2.5 text-sm leading-6 text-muted">{feature.text}</p>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      {/* INTELLIGENT DISPATCH */}
      <section className="relative overflow-hidden bg-navy-900 py-20 text-white sm:py-24">
        <div className="pointer-events-none absolute -right-24 top-0 h-96 w-96 rounded-full bg-tomato-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-10 h-80 w-80 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-tomato-300">Intelligent rider dispatch</p>
            <h2 className="font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
              The nearest available rider, <span className="text-tomato-300">automatically.</span>
            </h2>
            <p className="mt-4 max-w-xl text-base leading-7 text-slate-300">
              Dispatch never blocks an HTTP request. When the kitchen marks an order READY, the API enqueues a job. A separate BullMQ worker finds riders within the dispatch radius, sorts by distance and offers the order to the nearest eligible rider.
            </p>
            <ul className="mt-7 space-y-3.5">
              {[
                ['30-second offers', 'If the rider does not accept in time, the offer expires and the next nearest rider is tried.'],
                ['One order, one rider', 'A conditional database claim makes double assignment impossible.'],
                ['Capacity guard', 'A rider can never hold more active deliveries than their capacity.'],
                ['Safe retries', 'No-rider situations follow an exponential retry policy, and duplicate jobs are harmless.'],
              ].map(([title, text]) => (
                <li key={title} className="flex gap-3">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-tomato-500/20 text-tomato-300">
                    <Check size={14} strokeWidth={3} />
                  </span>
                  <p className="text-sm leading-6 text-slate-300">
                    <strong className="font-semibold text-white">{title}:</strong> {text}
                  </p>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-5 shadow-lift backdrop-blur sm:p-7">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Dispatch pipeline</p>
                <p className="mt-1 font-display text-lg font-bold">READY → queued → offered → accepted</p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Worker online
              </span>
            </div>
            <div className="mt-6 space-y-3">
              {[
                { icon: Store, label: 'Restaurant marks order READY', meta: 'Atomic status update', done: true },
                { icon: Layers, label: 'BullMQ dispatch job enqueued', meta: 'Redis queue · HTTP request returns immediately', done: true },
                { icon: Radar, label: 'Geo query finds nearby online riders', meta: '2dsphere index · sorted by distance', done: true },
                { icon: Timer, label: 'Nearest rider receives a 30s offer', meta: 'One open offer per order', done: true, active: true },
                { icon: Bike, label: 'Rider accepts → order assigned', meta: 'Capacity reserved atomically', done: false },
              ].map((step, index) => {
                const Icon = step.icon
                return (
                  <div key={step.label} className="flex items-center gap-3.5 rounded-2xl border border-white/10 bg-navy-950/30 p-3.5">
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${step.active ? 'bg-tomato-500 text-white shadow-glow' : step.done ? 'bg-white/10 text-emerald-300' : 'bg-white/5 text-slate-500'}`}>
                      <Icon size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white">{step.label}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">{step.meta}</p>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500">0{index + 1}</span>
                  </div>
                )
              })}
            </div>
            <p className="mt-4 text-[11px] leading-5 text-slate-400">
              Process illustration. Live dispatch state is available inside the rider, restaurant and admin dashboards.
            </p>
          </div>
        </div>
      </section>

      {/* REAL-TIME TRACKING */}
      <section className="py-20 sm:py-24">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div className="order-2 lg:order-1">
            <div className="card relative overflow-hidden p-3">
              <Map
                height="390px"
                center={{ lat: 9.928, lng: 78.123 }}
                zoom={15}
                fitKey="landing-preview"
                markers={[
                  { id: 'rest', type: 'restaurant', position: { lat: 9.9252, lng: 78.1198 }, title: 'Restaurant pickup', description: 'Order is packed and ready' },
                  { id: 'rider', type: 'rider', position: { lat: 9.9288, lng: 78.1238 }, title: 'Rider', description: 'Sends location every 5 seconds', pulse: true },
                  { id: 'dest', type: 'destination', position: { lat: 9.9302, lng: 78.1262 }, title: 'Delivery address', description: 'Customer destination' },
                ]}
                route={PREVIEW_ROUTE}
              />
              <span className="absolute left-5 top-5 z-[500] inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-bold text-navy-900 shadow-sm">
                <MapPin size={13} className="text-tomato-500" /> Illustrative route preview
              </span>
              <div className="grid grid-cols-3 gap-2 p-2 pt-3">
                {[
                  ['Live status', 'Every order event'],
                  ['Rider pings', 'Every 5 seconds'],
                  ['ETA', 'Clearly marked estimate'],
                ].map(([title, text]) => (
                  <div key={title} className="rounded-xl bg-[var(--surface-2)] px-3 py-2.5">
                    <p className="text-xs font-bold text-main">{title}</p>
                    <p className="mt-0.5 text-[10px] text-muted">{text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="order-1 lg:order-2">
            <SectionHeading
              eyebrow="Real-time delivery tracking"
              title="Watch your order move, not just change status."
              text="Customers see the restaurant, the assigned rider, the live location and the route to their door on an interactive OpenStreetMap. Socket.IO pushes updates through Redis to the right user only after an ownership check."
            />
            <div className="mt-7 grid gap-3 sm:grid-cols-2">
              {[
                { icon: Navigation, title: 'Live rider movement', text: 'Location updates arrive every 5 seconds while the rider is online.' },
                { icon: Route, title: 'Route and progress', text: 'Pickup and drop legs with clear order milestones.' },
                { icon: Clock3, title: 'Honest ETA', text: 'Based on distance and an assumed speed. Always labelled as an estimate.' },
                { icon: LockKeyhole, title: 'Private by design', text: 'Only the customer, owning restaurant, assigned rider and admins can subscribe.' },
              ].map((item) => {
                const Icon = item.icon
                return (
                  <div key={item.title} className="rounded-2xl border border-line bg-[var(--surface)] p-4">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-tomato-50 text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300">
                      <Icon size={17} />
                    </span>
                    <p className="mt-3 text-sm font-bold text-main">{item.title}</p>
                    <p className="mt-1 text-xs leading-5 text-muted">{item.text}</p>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      {/* SECURE PAYMENTS */}
      <section className="bg-[var(--surface-2)] py-20 sm:py-24">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div>
            <SectionHeading
              eyebrow="Secure payments"
              title="Payment trust comes from signatures, not from the browser."
              text="The frontend never decides that an order is paid. A provider-style webhook is verified with HMAC-SHA256 over the exact raw request body and a timestamp tolerance before the order moves from PLACED to ACCEPTED."
            />
            <div className="mt-7 flex flex-wrap gap-2">
              {['HMAC-SHA256', 'Raw-body verification', 'Replay protection', 'Timestamp tolerance', 'Idempotent events', 'Amount match'].map((tag) => (
                <span key={tag} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-main">
                  <Check size={13} className="text-emerald-500" /> {tag}
                </span>
              ))}
            </div>
          </div>
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300">
                  <Fingerprint size={18} />
                </span>
                <div>
                  <p className="text-sm font-bold text-main">Webhook verification</p>
                  <p className="text-[11px] text-muted">POST /api/payments/webhook</p>
                </div>
              </div>
              <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">200 OK</span>
            </div>
            <div className="space-y-3 p-5">
              {[
                ['1', 'Read the raw body', 'The exact bytes are kept before JSON parsing.'],
                ['2', 'Rebuild the signature', 'HMAC-SHA256(secret, "<timestamp>.<raw body>") is compared in constant time.'],
                ['3', 'Check the clock', 'Timestamps outside the tolerance window are rejected as stale.'],
                ['4', 'Remember the event', 'A unique event ID makes duplicates safe and replays harmless.'],
                ['5', 'Accept the order', 'Only a valid payment for the exact stored amount moves the order forward.'],
              ].map(([number, title, text]) => (
                <div key={number} className="flex gap-3 rounded-xl bg-[var(--surface-2)] p-3.5">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-navy-900 font-mono text-[11px] font-bold text-white dark:bg-tomato-500">{number}</span>
                  <div>
                    <p className="text-sm font-bold text-main">{title}</p>
                    <p className="mt-0.5 text-xs leading-5 text-muted">{text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* GEMINI SUPPORT */}
      <section className="py-20 sm:py-24">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-line bg-[var(--surface-2)] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-tomato-500 text-white">
                  <Bot size={19} />
                </span>
                <div>
                  <p className="text-sm font-bold text-main">Tomato AI Support</p>
                  <p className="text-[11px] text-muted">Answers from verified order tools</p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-1 text-[10px] font-bold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
                <Sparkles size={11} /> Gemini
              </span>
            </div>
            <div className="space-y-4 p-5">
              <div className="flex flex-wrap gap-2">
                {['Where is my order?', 'Why is my order late?', 'Has my rider accepted?', 'What is my ETA?'].map((question) => (
                  <span key={question} className="rounded-full border border-line bg-[var(--surface)] px-3 py-1.5 text-[11px] font-semibold text-muted">
                    {question}
                  </span>
                ))}
              </div>
              <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-navy-900 px-4 py-3 text-sm text-white dark:bg-tomato-500">
                Where is my order?
              </div>
              <div className="max-w-[92%] rounded-2xl rounded-bl-md border border-line bg-[var(--surface-2)] px-4 py-3">
                <p className="text-sm leading-6 text-main">
                  I can answer that from your real order data. Tomato first checks your order status, assigned rider, last location update and estimated arrival. If the rider location is unavailable, I will tell you instead of guessing.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {['Order status', 'Rider location', 'Timeline', 'ETA'].map((tool) => (
                    <span key={tool} className="rounded-md bg-[var(--surface)] px-2 py-1 font-mono text-[10px] font-semibold text-muted">
                      {tool}
                    </span>
                  ))}
                </div>
              </div>
              <p className="text-center text-[11px] text-muted">Illustrative conversation. Live answers use your own order records.</p>
            </div>
          </div>
          <div>
            <SectionHeading
              eyebrow="Gemini AI customer support"
              title="Helpful answers that stay anchored to real data."
              text="Before Gemini is called, the backend runs order tools for the authenticated customer. The model is instructed to use only that verified context and to say clearly when data cannot be retrieved."
            />
            <div className="mt-7 space-y-3">
              {[
                { icon: Bot, title: 'Gemini answers, never raw guesses', text: 'Order status, rider location, timeline and ETA are retrieved first — then Gemini explains them in plain language.' },
                { icon: BrainIcon, title: 'Delay classification for operations', text: 'Admins get AI-classified delay reasons from actual timestamps, offer outcomes and dispatch attempts.' },
                { icon: ShieldCheck, title: 'Ownership checked first', text: 'A customer cannot ask about, or receive, details from another customer’s order.' },
              ].map((item) => {
                const Icon = item.icon
                return (
                  <div key={item.title} className="flex gap-3.5 rounded-2xl border border-line bg-[var(--surface)] p-4">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300">
                      <Icon size={18} />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-main">{item.title}</p>
                      <p className="mt-1 text-xs leading-5 text-muted">{item.text}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how-it-works" className="scroll-mt-24 bg-[var(--surface-2)] py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            center
            eyebrow="How Tomato works"
            title="From craving to doorstep in four clear steps."
            text="One connected flow for customers, kitchens, riders and operations."
          />
          <div className="relative mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            <div className="pointer-events-none absolute left-[12%] right-[12%] top-9 hidden h-px bg-gradient-to-r from-transparent via-tomato-300 to-transparent lg:block" />
            {STEPS.map((step, index) => {
              const Icon = step.icon
              return (
                <div key={step.title} className="relative rounded-2xl border border-line bg-[var(--surface)] p-6 text-center shadow-card">
                  <span className="relative mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-tomato-500 text-white shadow-glow">
                    <Icon size={26} />
                    <span className="absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full border-2 border-[var(--surface)] bg-navy-900 font-mono text-[10px] font-bold text-white">
                      {index + 1}
                    </span>
                  </span>
                  <h3 className="mt-5 font-display text-base font-bold text-main">{step.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted">{step.text}</p>
                </div>
              )
            })}
          </div>
          <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link to="/register?role=customer" className="btn btn-primary btn-lg">
              Start ordering <ArrowRight size={17} />
            </Link>
            <Link to="/register?role=restaurant" className="btn btn-secondary btn-lg">
              <Store size={17} /> Partner as a restaurant
            </Link>
            <Link to="/register?role=rider" className="btn btn-secondary btn-lg">
              <Bike size={17} /> Ride with Tomato
            </Link>
          </div>
        </div>
      </section>

      {/* ABOUT */}
      <section id="about" className="scroll-mt-24 py-20 sm:py-24">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1fr_0.9fr] lg:px-8">
          <div>
            <SectionHeading
              eyebrow="About Tomato"
              title="A production-style delivery platform, not a static demo."
              text="Tomato is built as a complete MERN application for a city-scale delivery business. Every dashboard reads and writes real API data. Orders move through a strict lifecycle, dispatch runs asynchronously, and every real-time room is authenticated."
            />
            <div className="mt-7 flex flex-wrap gap-2">
              {['React + Vite', 'Node.js + Express', 'MongoDB + Mongoose', 'Redis + BullMQ', 'Socket.IO', 'Gemini API', 'JWT + bcrypt'].map((tech) => (
                <span key={tech} className="rounded-lg border border-line bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-muted">
                  {tech}
                </span>
              ))}
            </div>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/register" className="btn btn-primary">
                Create your account <ArrowRight size={16} />
              </Link>
              <a href={docsHref} target="_blank" rel="noreferrer" className="btn btn-secondary">
                View API docs
              </a>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { icon: TrendingUp, value: '1 city', label: 'Designed for ~50,000 orders per day', tone: 'text-tomato-500 bg-tomato-50 dark:bg-tomato-500/10' },
              { icon: Radar, value: '30s', label: 'Rider offer window, then automatic reassignment', tone: 'text-amber-600 bg-amber-50 dark:bg-amber-500/10' },
              { icon: Zap, value: '5s', label: 'Rider location update interval while online', tone: 'text-sky-600 bg-sky-50 dark:bg-sky-500/10' },
              { icon: ShieldCheck, value: '60s', label: 'Silence window before a rider is marked offline', tone: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-500/10' },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div key={item.value + item.label} className="card card-hover p-5">
                  <span className={`inline-grid h-10 w-10 place-items-center rounded-xl ${item.tone}`}>
                    <Icon size={19} />
                  </span>
                  <p className="mt-4 font-display text-2xl font-extrabold tracking-tight text-main">{item.value}</p>
                  <p className="mt-1.5 text-xs leading-5 text-muted">{item.label}</p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="px-4 pb-20 sm:px-6 lg:px-8">
        <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-gradient-to-br from-tomato-600 via-tomato-500 to-orange-500 px-6 py-12 text-center text-white shadow-lift sm:px-12 sm:py-16">
          <div className="pointer-events-none absolute -left-10 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-20 -right-10 h-64 w-64 rounded-full bg-navy-900/20 blur-2xl" />
          <div className="relative">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-bold backdrop-blur">
              <Utensils size={14} /> Your next meal is already getting closer
            </span>
            <h2 className="mx-auto mt-5 max-w-2xl font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
              Ready to taste the smarter way to deliver?
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-white/85 sm:text-base">
              Order as a customer, manage a kitchen, earn as a rider, or run the whole city from the admin console.
            </p>
            <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link to="/register" className="btn btn-lg bg-white text-tomato-600 shadow-lg hover:bg-tomato-50">
                Get Started <ArrowRight size={17} />
              </Link>
              <Link to="/login" className="btn btn-lg border border-white/35 bg-white/10 text-white backdrop-blur hover:bg-white/20">
                Login to Tomato
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-line bg-[var(--surface)] pb-8 pt-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <div>
              <Logo />
              <p className="mt-4 max-w-sm text-sm leading-6 text-muted">
                Tomato is an AI-powered food delivery, intelligent rider dispatch and real-time tracking platform for modern cities.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-2)] px-3 py-1.5 text-[11px] font-semibold text-muted">
                  <BarChart3 size={13} className="text-tomato-500" /> Live dashboards
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-2)] px-3 py-1.5 text-[11px] font-semibold text-muted">
                  <Wallet size={13} className="text-tomato-500" /> Signed payments
                </span>
              </div>
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-main">Platform</h4>
              <ul className="mt-4 space-y-2.5 text-sm text-muted">
                <li><Link to="/login?role=customer" className="transition hover:text-tomato-500">Customer login</Link></li>
                <li><Link to="/login?role=restaurant" className="transition hover:text-tomato-500">Restaurant login</Link></li>
                <li><Link to="/login?role=rider" className="transition hover:text-tomato-500">Rider login</Link></li>
                <li><Link to="/admin/login" className="transition hover:text-tomato-500">Admin login</Link></li>
                <li><Link to="/register" className="transition hover:text-tomato-500">Create an account</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-main">Explore</h4>
              <ul className="mt-4 space-y-2.5 text-sm text-muted">
                <li><a href="#features" className="transition hover:text-tomato-500">Features</a></li>
                <li><a href="#how-it-works" className="transition hover:text-tomato-500">How it works</a></li>
                <li><a href="#about" className="transition hover:text-tomato-500">About</a></li>
                <li><a href="#home" className="transition hover:text-tomato-500">Back to top</a></li>
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-main">Developers</h4>
              <ul className="mt-4 space-y-2.5 text-sm text-muted">
                <li><a href={docsHref} target="_blank" rel="noreferrer" className="transition hover:text-tomato-500">Swagger API docs</a></li>
                <li><a href="/api/health" target="_blank" rel="noreferrer" className="transition hover:text-tomato-500">API health check</a></li>
                <li className="inline-flex items-center gap-1.5"><CreditCard size={13} /> Mock signed webhook</li>
                <li className="inline-flex items-center gap-1.5"><Clock3 size={13} /> ETA is always an estimate</li>
              </ul>
            </div>
          </div>
          <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-line pt-6 text-xs text-muted sm:flex-row">
            <p>© {new Date().getFullYear()} Tomato. Built for real delivery operations.</p>
            <p className="inline-flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-emerald-500" /> Secure JWT auth · Verified webhooks · Grounded AI
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}

// Small alias keeps the feature list readable without importing a second bot icon.
function BrainIcon(props) {
  return <Sparkles {...props} />
}
