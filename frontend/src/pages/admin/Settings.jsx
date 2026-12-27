import { useCallback, useEffect, useState } from 'react'
import {
  Bike,
  BrainCircuit,
  CreditCard,
  ExternalLink,
  FileCode2,
  Info,
  Lock,
  RefreshCw,
  Server,
  Settings as SettingsIcon,
  ShieldCheck,
  Timer,
  UserCog,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import { CardsSkeleton, ErrorState } from '../../components/Loading'
import { useAuth } from '../../hooks/useAuth'
import adminService from '../../services/adminService'
import { shortId } from '../../utils/format'

function EnvCode({ children }) {
  return <code className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-muted">{children}</code>
}

function Value({ children }) {
  return <span className="font-display text-sm font-extrabold text-main">{children}</span>
}

function SettingRow({ label, env, children, hint }) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        <p className="text-xs font-bold text-main">
          {label} {env ? <EnvCode>{env}</EnvCode> : null}
        </p>
        {hint && <p className="mt-1 text-[11px] leading-5 text-muted">{hint}</p>}
      </div>
      <div className="shrink-0 text-right">{children}</div>
    </div>
  )
}

function SettingsGroup({ icon: Icon, title, subtitle, tone = 'bg-[var(--surface-2)] text-main', children }) {
  return (
    <section className="card overflow-hidden">
      <div className="flex items-start gap-3 border-b border-line px-4 py-4">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone}`}>
          <Icon size={18} />
        </span>
        <div>
          <h2 className="font-display text-base font-bold text-main">{title}</h2>
          <p className="mt-0.5 text-[11px] leading-5 text-muted">{subtitle}</p>
        </div>
      </div>
      <div className="divide-y divide-[var(--line)]">{children}</div>
    </section>
  )
}

export default function Settings() {
  const { user } = useAuth()
  const [settings, setSettings] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await adminService.settings()
      setSettings(res.settings || null)
    } catch (err) {
      setError(err.message || 'Could not load platform settings.')
    } finally {
      setLoading(false)
    }
  }, [reloadKey])

  useEffect(() => {
    void load()
  }, [load])

  const dispatch = settings?.dispatch || {}
  const riders = settings?.riders || {}
  const payments = settings?.payments || {}
  const ai = settings?.ai || {}
  const taxPercent = Number.isFinite(Number(settings?.taxRate)) ? Math.round(Number(settings.taxRate) * 10000) / 100 : null
  const adminName = user?.name || 'Tomato Admin'

  return (
    <div>
      <PageHeader
        eyebrow="Admin · Settings"
        title="Platform settings"
        subtitle="Read-only view of the runtime configuration the API and dispatch worker are using right now. Secrets are never returned — only whether they are configured."
        actions={
          <button type="button" onClick={() => setReloadKey((value) => value + 1)} disabled={loading} className="btn btn-secondary">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      {error ? (
        <ErrorState title="Settings could not be loaded" message={error} onRetry={() => setReloadKey((value) => value + 1)} />
      ) : loading && !settings ? (
        <div className="space-y-5">
          <div className="card h-28 animate-pulse" />
          <CardsSkeleton count={4} className="xl:grid-cols-2" />
        </div>
      ) : settings ? (
        <>
          {/* ADMIN IDENTITY */}
          <div className="card mb-5 flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-navy-900 font-display text-base font-extrabold text-white dark:bg-tomato-500">
                {String(adminName).split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.13em] text-tomato-500">Signed in as administrator</p>
                <p className="mt-1 font-display text-base font-bold text-main">{adminName}</p>
                <p className="mt-0.5 text-xs text-muted">{user?.email || '—'}</p>
                {user?.id && <p className="mt-0.5 font-mono text-[10px] text-muted">Admin ID: {shortId(user.id, 10)}</p>}
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-2xl bg-[var(--surface-2)] px-4 py-3 text-[11px] leading-5 text-muted md:max-w-md">
              <Lock size={14} className="mt-0.5 shrink-0 text-tomato-500" />
              <p>
                The admin account is seeded from backend environment variables (<EnvCode>ADMIN_EMAIL</EnvCode>, <EnvCode>ADMIN_PASSWORD</EnvCode>). The password is never
                sent to or bundled into the frontend.
              </p>
            </div>
          </div>

          <div className="grid items-start gap-5 xl:grid-cols-2">
            {/* RUNTIME */}
            <SettingsGroup
              icon={Server}
              title="Runtime &amp; billing"
              subtitle="Environment, currency and tax applied to new orders."
              tone="bg-navy-900 text-white dark:bg-white/10"
            >
              <SettingRow label="Environment" env="NODE_ENV">
                <span className="inline-flex rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-bold capitalize text-main">{settings.environment}</span>
              </SettingRow>
              <SettingRow label="Currency" env="CURRENCY" hint="All order totals and payments are stored in this currency.">
                <Value>{settings.currency}</Value>
              </SettingRow>
              <SettingRow label="Tax rate" env="DEFAULT_TAX_RATE" hint="Added to the item subtotal at checkout; shown to customers before payment.">
                <Value>{taxPercent != null ? `${taxPercent}%` : '—'}</Value>
              </SettingRow>
              <SettingRow label="Evaluation actor hooks" env="ENABLE_EVAL_ACTORS" hint="When enabled, POST /api/eval/actors can create disposable riders, restaurants, customers and their tokens.">
                <StatusBadge
                  status={settings.evaluationActorsEnabled ? 'available' : 'offline'}
                  label={settings.evaluationActorsEnabled ? 'Enabled' : 'Disabled'}
                  size="xs"
                />
              </SettingRow>
            </SettingsGroup>

            {/* DISPATCH */}
            <SettingsGroup
              icon={Bike}
              title="Dispatch engine"
              subtitle="BullMQ worker and offer rules. Dispatch jobs never run inside HTTP requests."
              tone="bg-tomato-50 text-tomato-600 dark:bg-tomato-500/10 dark:text-tomato-300"
            >
              <SettingRow label="Search radius" env="DISPATCH_RADIUS_KM" hint="Maximum straight-line distance from kitchen to rider used by the geo query.">
                <Value>{dispatch.radiusKm} km</Value>
              </SettingRow>
              <SettingRow label="Maximum attempts" env="DISPATCH_MAX_ATTEMPTS" hint="After the last attempt fails, the order is marked dispatch exhausted and needs a manual retry.">
                <Value>{dispatch.maxAttempts}</Value>
              </SettingRow>
              <SettingRow label="Offer expiry" env="OFFER_EXPIRY_SECONDS" hint="A pending offer becomes unacceptably expired after this window, then the next rider is tried.">
                <Value>{dispatch.offerExpirySeconds} s</Value>
              </SettingRow>
              <SettingRow label="Worker concurrency" env="DISPATCH_WORKER_CONCURRENCY" hint="Number of dispatch jobs the worker processes in parallel.">
                <Value>{dispatch.workerConcurrency}</Value>
              </SettingRow>
              <SettingRow label="Retry backoff" env="DISPATCH_RETRY_BASE_MS / DISPATCH_RETRY_MAX_MS" hint="Exponential backoff between dispatch attempts.">
                <Value>{dispatch.retryBaseMs} ms → {dispatch.retryMaxMs} ms</Value>
              </SettingRow>
              <SettingRow label="Average rider speed" env="AVERAGE_RIDER_SPEED_KMH" hint="Used with straight-line distance for ETA estimates only.">
                <Value>{dispatch.averageRiderSpeedKmh} km/h</Value>
              </SettingRow>
              <SettingRow label="Restaurant prep time" env="RESTAURANT_PREP_MINUTES" hint="Fallback prep time in ETA calculations when a kitchen has none.">
                <Value>{dispatch.restaurantPrepMinutes} min</Value>
              </SettingRow>
            </SettingsGroup>

            {/* RIDER PRESENCE */}
            <SettingsGroup
              icon={Timer}
              title="Rider presence"
              subtitle="Location freshness, silent-rider sweep and default capacity."
              tone="bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300"
            >
              <SettingRow label="Silence threshold" env="RIDER_SILENCE_SECONDS" hint="Online riders with no location ping for this long are treated as offline and are not offered orders.">
                <Value>{riders.silenceSeconds} s</Value>
              </SettingRow>
              <SettingRow label="Offline sweep interval" env="OFFLINE_SWEEP_INTERVAL_MS" hint="How often the background sweep looks for silent riders.">
                <Value>{riders.offlineSweepIntervalMs} ms ({Math.round((Number(riders.offlineSweepIntervalMs) || 0) / 1000)} s)</Value>
              </SettingRow>
              <SettingRow label="Default rider capacity" env="RIDER_CAPACITY_DEFAULT" hint="Applied to new rider accounts; admins can adjust it per rider, never below active orders.">
                <Value>{riders.defaultCapacity}</Value>
              </SettingRow>
              <SettingRow label="Rider app ping interval" hint="Fixed by the rider dashboard: online riders send their location every 5 seconds while the app is open.">
                <Value>5 s</Value>
              </SettingRow>
            </SettingsGroup>

            {/* PAYMENTS */}
            <SettingsGroup
              icon={CreditCard}
              title="Payments &amp; webhooks"
              subtitle="HMAC-signed webhook verification and idempotency."
              tone="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300"
            >
              <SettingRow label="Payment provider" hint="Mock provider: checkout is simulated server-side and confirmed only through a signed webhook.">
                <Value className="capitalize">{payments.provider || 'mock'}</Value>
              </SettingRow>
              <SettingRow label="Webhook signing secret" env="WEBHOOK_SECRET" hint="Used to verify X-Signature HMAC-SHA256. The secret value is never sent to the browser.">
                <StatusBadge
                  status={payments.webhookSecretConfigured ? 'paid' : 'failed'}
                  label={payments.webhookSecretConfigured ? 'Configured' : 'Not configured'}
                  size="xs"
                />
              </SettingRow>
              <SettingRow label="Webhook timestamp tolerance" env="WEBHOOK_TOLERANCE_SECONDS" hint="Signed webhooks older or newer than this are rejected as stale.">
                <Value>{payments.webhookToleranceSeconds} s</Value>
              </SettingRow>
              <SettingRow label="Event idempotency" hint="Each verified webhook event ID is stored once, so duplicate deliveries cannot double-charge or double-transition.">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck size={13} /> Enforced
                </span>
              </SettingRow>
            </SettingsGroup>

            {/* AI */}
            <SettingsGroup
              icon={BrainCircuit}
              title="AI support &amp; classification"
              subtitle="Gemini is the only AI provider. No other model provider is called."
              tone="bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300"
            >
              <SettingRow label="Provider" hint="Customer support answers and delay classification both use Gemini.">
                <Value className="capitalize">{ai.provider || 'gemini'}</Value>
              </SettingRow>
              <SettingRow label="Model" env="GEMINI_MODEL">
                <Value className="font-mono text-xs">{ai.model || '—'}</Value>
              </SettingRow>
              <SettingRow label="Gemini API key" env="GEMINI_API_KEY" hint="When missing, support and classification answer from deterministic tool-grounded rules and label their source honestly.">
                <StatusBadge status={ai.configured ? 'available' : 'pending'} label={ai.configured ? 'Configured' : 'Not configured'} size="xs" />
              </SettingRow>
              <SettingRow label="Support endpoint" hint="POST /api/support/ask returns an answer plus grounded order, payment, dispatch and offer facts.">
                <code className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-main">/api/support/ask</code>
              </SettingRow>
              <SettingRow label="Delay classification endpoint" hint="POST /api/admin/ai/classify re-runs classification for late orders (admin only).">
                <code className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-main">/api/admin/ai/classify</code>
              </SettingRow>
            </SettingsGroup>

            {/* API & DOCS */}
            <SettingsGroup
              icon={FileCode2}
              title="API, documentation &amp; real-time"
              subtitle="Reference endpoints exposed by this Tomato backend."
              tone="bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300"
            >
              <SettingRow label="Health check" hint="Returns status and timestamp; used by deploys and uptime checks.">
                <a href="/api/health" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-bold text-tomato-600 hover:underline dark:text-tomato-300">
                  GET /api/health <ExternalLink size={11} />
                </a>
              </SettingRow>
              <SettingRow label="OpenAPI JSON" hint="Machine-readable OpenAPI 3 description of every endpoint.">
                <a href="/openapi.json" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-bold text-tomato-600 hover:underline dark:text-tomato-300">
                  GET /openapi.json <ExternalLink size={11} />
                </a>
              </SettingRow>
              <SettingRow label="Swagger UI" hint="Interactive API documentation, proxied by the frontend dev server.">
                <a href="/docs/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-bold text-tomato-600 hover:underline dark:text-tomato-300">
                  Open /docs <ExternalLink size={11} />
                </a>
              </SettingRow>
              <SettingRow label="Socket.IO" hint="Rooms: order:{id}, rider:{id}, restaurant:{id} and admin:dispatch. Used for live tracking, offers and dispatch updates.">
                <Value className="text-xs">/socket.io</Value>
              </SettingRow>
            </SettingsGroup>
          </div>

          <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-line bg-[var(--surface)] px-4 py-3.5 text-[11px] leading-5 text-muted">
            <Info size={14} className="mt-0.5 shrink-0 text-tomato-500" />
            <p>
              These values are read from backend environment variables at startup. To change one, update the API and worker environment and restart both processes so
              they share the same configuration. Settings cannot be edited from this page.
            </p>
          </div>
        </>
      ) : null}
    </div>
  )
}
