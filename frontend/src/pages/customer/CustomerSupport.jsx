import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock3,
  Navigation,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  Wrench,
} from 'lucide-react'
import PageHeader from '../../components/PageHeader'
import StatusBadge from '../../components/StatusBadge'
import { Spinner } from '../../components/Loading'
import { useToast } from '../../components/Toast'
import { useAuth } from '../../hooks/useAuth'
import orderService from '../../services/orderService'
import { formatTime, shortId } from '../../utils/format'

const SUGGESTIONS = [
  'Where is my order?',
  'Why is my order late?',
  'Has my rider accepted the order?',
  'What is my estimated delivery time?',
  'What is my current order status?',
]

function sourceLabel(source) {
  if (source === 'gemini' || source === 'gemini-mock') return 'Answered by Gemini from verified order data'
  if (source === 'tool-fallback') return 'Grounded reply from verified order data'
  return 'Tomato Support'
}

export default function CustomerSupport() {
  const { user } = useAuth()
  const toast = useToast()
  const firstName = (user?.name || 'there').split(' ')[0]
  const [orders, setOrders] = useState([])
  const [orderId, setOrderId] = useState('')
  const [input, setInput] = useState('')
  const [thinking, setThinking] = useState(false)
  const [error, setError] = useState('')
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Hi ${firstName}! I am Tomato Support. Ask me where your order is, why it may be late, whether a rider accepted it, or what your estimated delivery time is. I answer only from your real order data and tell you when something cannot be retrieved.`,
      source: 'welcome',
    },
  ])
  const counter = useRef(0)
  const scrollRef = useRef(null)

  useEffect(() => {
    let active = true
    orderService
      .list({ limit: 20, sort: 'newest' })
      .then((data) => {
        if (active) setOrders(data.orders || [])
      })
      .catch(() => {
        if (active) setOrders([])
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const node = scrollRef.current
    if (node) node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' })
  }, [messages, thinking])

  const nextId = () => {
    counter.current += 1
    return `msg-${Date.now()}-${counter.current}`
  }

  const resetChat = () => {
    counter.current += 1
    setMessages([
      {
        id: `welcome-${counter.current}`,
        role: 'assistant',
        content: `Fresh start, ${firstName}. What would you like to check about your order?`,
        source: 'welcome',
      },
    ])
    setError('')
    setInput('')
  }

  const ask = async (rawQuestion) => {
    const question = String(rawQuestion || '').trim()
    if (!question || thinking) return
    setError('')
    setInput('')
    const userMessage = { id: nextId(), role: 'user', content: question }
    setMessages((current) => [...current, userMessage])
    setThinking(true)
    try {
      const response = await orderService.askSupport(question, orderId || undefined)
      setMessages((current) => [
        ...current,
        {
          id: nextId(),
          role: 'assistant',
          content: response.answer,
          source: response.source,
          grounded: response.grounded,
          toolsUsed: response.toolsUsed || [],
          notice: response.notice,
          orderId: response.orderId,
          data: response.data,
        },
      ])
    } catch (err) {
      const message = err.message || 'Support is unavailable right now. Please try again.'
      setError(message)
      toast.error(message)
    } finally {
      setThinking(false)
    }
  }

  const onSubmit = (event) => {
    event.preventDefault()
    void ask(input)
  }

  const onKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void ask(input)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Customer · Gemini AI"
        title="AI customer support"
        subtitle="Ask about your real orders. Tomato retrieves order details, rider location, timeline and ETA through backend tools before answering."
        actions={
          <button type="button" onClick={resetChat} className="btn btn-secondary" disabled={thinking}>
            <Trash2 size={15} /> New chat
          </button>
        }
      />

      <div className="grid items-start gap-6 xl:grid-cols-[1.65fr_1fr]">
        {/* CHAT */}
        <section className="card flex min-h-[68vh] flex-col overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-line bg-[var(--surface-2)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 to-tomato-500 text-white shadow-glow">
                <Bot size={21} />
                <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--surface-2)] bg-emerald-500" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-main">Tomato Support</h2>
                <p className="text-[11px] text-muted">Grounded in live order tools · powered by Gemini</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="support-order" className="shrink-0 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
                Order
              </label>
              <select
                id="support-order"
                value={orderId}
                onChange={(event) => setOrderId(event.target.value)}
                className="input h-9 max-w-[230px] py-1.5 text-xs"
              >
                <option value="">Auto: latest active order</option>
                {orders.map((order) => (
                  <option key={order.id} value={order.id}>
                    #{shortId(order.id)} · {order.restaurant?.name || 'Order'} · {order.status}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div ref={scrollRef} className="scroll-thin flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-5" style={{ maxHeight: '560px', minHeight: '340px' }}>
            {messages.map((message) =>
              message.role === 'user' ? (
                <div key={message.id} className="flex justify-end gap-2.5">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-navy-900 px-4 py-3 text-sm leading-6 text-white dark:bg-tomato-500">
                    {message.content}
                  </div>
                  <span className="mt-1 hidden h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--surface-2)] text-muted sm:grid">
                    <User size={15} />
                  </span>
                </div>
              ) : (
                <div key={message.id} className="flex items-start gap-2.5">
                  <span className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-tomato-500 text-white">
                    <Bot size={15} />
                  </span>
                  <div className="min-w-0 max-w-[90%]">
                    <div className="rounded-2xl rounded-bl-md border border-line bg-[var(--surface-2)] px-4 py-3">
                      <p className="whitespace-pre-wrap text-sm leading-6 text-main">{message.content}</p>
                      {message.source === 'tool-fallback' && (
                        <p className="mt-2 rounded-lg bg-[var(--surface)] px-2.5 py-1.5 text-[10px] leading-4 text-muted">
                          Gemini is not configured in this environment, so this reply was generated deterministically from the verified order data.
                        </p>
                      )}
                      {message.notice && message.source !== 'tool-fallback' && (
                        <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[10px] leading-4 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                          <AlertCircle size={11} className="mt-0.5 shrink-0" /> {message.notice}
                        </p>
                      )}
                    </div>
                    {message.role === 'assistant' && message.source !== 'welcome' && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-muted">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                            message.source === 'tool-fallback'
                              ? 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                              : 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300'
                          }`}
                        >
                          {message.source === 'tool-fallback' ? <Wrench size={10} /> : <Sparkles size={10} />}
                          {message.source === 'tool-fallback' ? 'Verified data fallback' : 'Gemini'}
                        </span>
                        {message.toolsUsed?.length > 0 && (
                          <span className="inline-flex items-center gap-1" title={message.toolsUsed.join(', ')}>
                            <ShieldCheck size={11} className="text-emerald-500" /> {message.toolsUsed.length} order tools used
                          </span>
                        )}
                        {message.data?.orderId && (
                          <Link
                            to={`/customer/orders/${message.data.orderId}/confirmation`}
                            className="inline-flex items-center gap-1 font-bold text-tomato-500 hover:underline"
                          >
                            Order #{shortId(message.data.orderId)} <ArrowRight size={11} />
                          </Link>
                        )}
                      </div>
                    )}
                    {message.data && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <StatusBadge status={message.data.status} label={message.data.status === 'ACCEPTED' ? 'Preparing' : undefined} size="xs" />
                        {message.data.riderAssigned ? (
                          <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-semibold text-muted">Rider: {message.data.riderName || 'assigned'}</span>
                        ) : (
                          <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-semibold text-muted">No rider yet</span>
                        )}
                        {message.data.etaMinutes ? (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                            ETA ~{message.data.etaMinutes} min (estimate)
                          </span>
                        ) : null}
                        {message.data.riderLocationAvailable === false && message.data.riderAssigned ? (
                          <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-semibold text-muted">Rider location unavailable</span>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>
              ),
            )}

            {thinking && (
              <div className="flex items-start gap-2.5">
                <span className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-tomato-500 text-white">
                  <Bot size={15} />
                </span>
                <div className="flex items-center gap-3 rounded-2xl rounded-bl-md border border-line bg-[var(--surface-2)] px-4 py-3">
                  <span className="flex items-center gap-1">
                    {[0, 1, 2].map((dot) => (
                      <span
                        key={dot}
                        className="h-1.5 w-1.5 animate-bounce rounded-full bg-tomato-500"
                        style={{ animationDelay: `${dot * 0.14}s` }}
                      />
                    ))}
                  </span>
                  <span className="text-xs font-medium text-muted">Checking your verified order data…</span>
                </div>
              </div>
            )}
            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-700 dark:border-red-500/25 dark:bg-red-500/10 dark:text-red-300">
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <p className="leading-5">{error} Your question was not answered. Please try again.</p>
              </div>
            )}
          </div>

          <div className="border-t border-line bg-[var(--surface)] px-4 pb-4 pt-3.5 sm:px-5">
            <div className="scroll-thin -mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1">
              {SUGGESTIONS.map((question) => (
                <button
                  key={question}
                  type="button"
                  onClick={() => ask(question)}
                  disabled={thinking}
                  className="shrink-0 rounded-full border border-line bg-[var(--surface-2)] px-3.5 py-2 text-xs font-semibold text-main transition hover:border-tomato-300 hover:text-tomato-600 disabled:opacity-50 dark:hover:text-tomato-300"
                >
                  {question}
                </button>
              ))}
            </div>
            <form onSubmit={onSubmit} className="flex items-end gap-2">
              <label htmlFor="support-input" className="sr-only">
                Ask a question about your order
              </label>
              <textarea
                id="support-input"
                rows={1}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={onKeyDown}
                maxLength={1000}
                placeholder="Ask about your order… (Enter to send, Shift+Enter for a new line)"
                className="input max-h-32 min-h-[46px] flex-1 resize-none py-3"
                disabled={thinking}
              />
              <button type="submit" disabled={thinking || !input.trim()} className="btn btn-primary h-[46px] shrink-0 px-4">
                {thinking ? <Spinner size={17} /> : <Send size={17} />}
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
            <p className="mt-2 text-[10px] leading-4 text-muted">
              Tomato Support never invents an order status, rider location or delivery time. ETA answers are estimates. Questions outside your Tomato orders are declined.
            </p>
          </div>
        </section>

        {/* SIDE INFO */}
        <aside className="space-y-5">
          <section className="card p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300">
                <ShieldCheck size={19} />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-main">How answers are grounded</h2>
                <p className="text-xs text-muted">Application tools run before the model</p>
              </div>
            </div>
            <ol className="mt-5 space-y-4">
              {[
                ['Find the right order', 'Your customer ID is checked, so another customer’s order can never be read. The selected order is used, or your latest active one.'],
                ['Retrieve verified data', 'Order status, rider assignment, rider location, timeline and ETA come from MongoDB through backend tools.'],
                ['Explain without inventing', 'Gemini uses only that verified context. Missing data is reported as unavailable, never guessed.'],
              ].map(([title, text], index) => (
                <li key={title} className="flex gap-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-navy-900 font-mono text-[11px] font-bold text-white dark:bg-tomato-500">
                    {index + 1}
                  </span>
                  <div>
                    <p className="text-sm font-bold text-main">{title}</p>
                    <p className="mt-0.5 text-xs leading-5 text-muted">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-5 flex items-start gap-2 rounded-xl bg-[var(--surface-2)] px-3.5 py-3 text-[11px] leading-5 text-muted">
              <Sparkles size={14} className="mt-0.5 shrink-0 text-violet-500" />
              <p>
                Gemini API is the only AI provider. If <code className="font-mono">GEMINI_API_KEY</code> is not configured, Tomato still answers from the same verified
                data using a deterministic fallback and labels the reply as a verified-data fallback.
              </p>
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-main">Your recent orders</h2>
              <Link to="/customer/orders" className="text-xs font-bold text-tomato-500 hover:underline">
                View all
              </Link>
            </div>
            {orders.length === 0 ? (
              <p className="mt-3 rounded-xl bg-[var(--surface-2)] px-4 py-4 text-xs leading-5 text-muted">
                No orders found yet. Place an order first, then ask Support about it.
              </p>
            ) : (
              <div className="mt-3 space-y-1.5">
                {orders.slice(0, 6).map((order) => (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => setOrderId(order.id === orderId ? '' : order.id)}
                    className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${
                      orderId === order.id
                        ? 'border-tomato-300 bg-tomato-50 dark:border-tomato-500/30 dark:bg-tomato-500/10'
                        : 'border-line bg-[var(--surface-2)] hover:border-tomato-200'
                    }`}
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--surface)] text-tomato-500 shadow-sm">
                      <Clock3 size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-main">
                        #{shortId(order.id)} · {order.restaurant?.name || 'Order'}
                      </span>
                      <span className="mt-0.5 block text-[10px] text-muted">
                        {formatTime(order.createdAt)} · {order.status}
                      </span>
                    </span>
                    {orderId === order.id ? (
                      <CheckCircle2 size={15} className="shrink-0 text-tomato-500" />
                    ) : (
                      <ArrowRight size={14} className="shrink-0 text-muted" />
                    )}
                  </button>
                ))}
                {orderId && (
                  <Link
                    to={`/customer/tracking/${orderId}`}
                    className="btn btn-secondary btn-sm mt-2 w-full"
                  >
                    <Navigation size={14} /> Open live tracking for this order
                  </Link>
                )}
              </div>
            )}
            <p className="mt-3 text-[11px] leading-5 text-muted">
              Tap an order to ask about it specifically. Leave nothing selected to let Tomato find your latest active order automatically.
            </p>
          </section>
        </aside>
      </div>
    </div>
  )
}
