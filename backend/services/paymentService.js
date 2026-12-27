import crypto from 'node:crypto'
import mongoose from 'mongoose'
import Order from '../models/Order.js'
import Payment from '../models/Payment.js'
import WebhookEvent from '../models/WebhookEvent.js'
import { env } from '../config/env.js'
import { ApiError } from '../utils/ApiError.js'
import { ORDER_STATUS, PAYMENT_STATUS } from '../utils/constants.js'
import { getHydratedOrder } from './orderService.js'
import { buildTrackingSnapshot } from './etaService.js'
import { adminRoom, orderRoom, publishRealtime, restaurantRoom } from '../utils/realtime.js'

const HEX_OBJECT_ID = /^[a-f\d]{24}$/i

/** Create the X-Signature header for a raw body. Used by tests and mock checkout. */
export function signWebhook(rawBody, timestamp = Math.floor(Date.now() / 1000), secret = env.WEBHOOK_SECRET) {
  const body = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody)
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${body}`, 'utf8')
    .digest('hex')
  return `t=${timestamp},v1=${signature}`
}

/**
 * Verify HMAC-SHA256 signature over "<t>.<raw body>" with timestamp tolerance.
 * Returns the parsed timestamp on success; throws ApiError otherwise.
 */
export function verifyWebhookSignature({ rawBody, signature, now = new Date() }) {
  if (!signature || typeof signature !== 'string') {
    throw ApiError.badRequest('Missing X-Signature header', 'SIGNATURE_REQUIRED')
  }
  const parts = Object.fromEntries(
    signature
      .split(',')
      .map((part) => part.trim().split('='))
      .filter((pair) => pair.length === 2)
      .map(([key, value]) => [key, value]),
  )
  const timestamp = Number(parts.t)
  const providedHex = parts.v1
  if (!Number.isInteger(timestamp) || !providedHex || !/^[a-f\d]{64}$/i.test(providedHex)) {
    throw ApiError.badRequest('Malformed X-Signature header', 'INVALID_SIGNATURE_HEADER')
  }
  const nowSeconds = Math.floor(now.getTime() / 1000)
  if (Math.abs(nowSeconds - timestamp) > env.WEBHOOK_TOLERANCE_SECONDS) {
    throw ApiError.badRequest('Webhook timestamp is outside the allowed tolerance', 'WEBHOOK_TIMESTAMP_INVALID')
  }
  const body = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody ?? '')
  const expectedHex = crypto
    .createHmac('sha256', env.WEBHOOK_SECRET)
    .update(`${timestamp}.${body}`, 'utf8')
    .digest('hex')
  const provided = Buffer.from(providedHex.toLowerCase(), 'hex')
  const expected = Buffer.from(expectedHex, 'hex')
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    throw ApiError.unauthorized('Webhook signature verification failed', 'INVALID_SIGNATURE')
  }
  return { timestamp }
}

function classifyEventType(type) {
  const value = String(type || '').toLowerCase()
  if (/(refund)/.test(value)) return 'refunded'
  if (/(fail|cancel)/.test(value)) return 'failed'
  if (/(succeed|success|paid|completed)/.test(value)) return 'paid'
  return null
}

export function normalizeWebhookEvent(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw ApiError.badRequest('Webhook payload must be a JSON object', 'INVALID_PAYLOAD')
  }
  const data = payload.data && typeof payload.data === 'object' ? payload.data : payload
  const eventId = String(payload.id ?? payload.eventId ?? payload.event_id ?? '').trim()
  const type = String(payload.type ?? payload.event_type ?? '').trim()
  const orderId = String(data.orderId ?? data.order_id ?? payload.orderId ?? payload.order_id ?? '').trim()
  const rawAmount = data.amount ?? payload.amount
  const amount = rawAmount === undefined || rawAmount === null || rawAmount === '' ? null : Number(rawAmount)
  const currency = data.currency ?? payload.currency
  const paymentStatus = classifyEventType(type)

  if (!eventId || eventId.length > 200) throw ApiError.badRequest('Webhook event id is required', 'INVALID_EVENT_ID')
  if (!type) throw ApiError.badRequest('Webhook event type is required', 'INVALID_EVENT_TYPE')
  if (!HEX_OBJECT_ID.test(orderId)) throw ApiError.badRequest('Webhook orderId is invalid', 'INVALID_ORDER_ID')
  if (!paymentStatus) throw ApiError.badRequest(`Unsupported webhook event type: ${type}`, 'UNSUPPORTED_EVENT_TYPE')
  if (amount !== null && (!Number.isFinite(amount) || amount < 0)) {
    throw ApiError.badRequest('Webhook amount must be a non-negative number', 'INVALID_AMOUNT')
  }
  if (paymentStatus === 'paid' && amount === null) {
    throw ApiError.badRequest('Webhook amount is required for payment success events', 'AMOUNT_REQUIRED')
  }
  return { eventId, type, orderId, amount, currency, paymentStatus }
}

async function publishPaymentUpdate(orderId, eventId, eventType) {
  try {
    const hydrated = await getHydratedOrder(orderId)
    if (hydrated) {
      const snapshot = await buildTrackingSnapshot(hydrated)
      await publishRealtime(orderRoom(hydrated.id), 'order:update', snapshot)
      await publishRealtime(restaurantRoom(hydrated.restaurantId), 'restaurant:order', {
        type: 'payment_update',
        eventType,
        order: hydrated,
        at: new Date().toISOString(),
      })
      await publishRealtime(adminRoom(), 'dispatch:update', {
        type: 'payment_update',
        eventId,
        eventType,
        orderId: hydrated.id,
        order: hydrated,
        at: new Date().toISOString(),
      })
    }
  } catch (error) {
    console.error('[payments] realtime publish failed:', error.message)
  }
}

async function markPaid({ order, event, now }) {
  // Late success for a cancelled order: record the money, but never revive the order.
  if (order.status === ORDER_STATUS.CANCELLED) {
    await Payment.findOneAndUpdate(
      { orderId: order._id },
      {
        $setOnInsert: {
          orderId: order._id,
          amount: order.total,
          currency: order.currency,
          provider: 'mock',
          webhookEventId: event.eventId,
        },
        $set: { paymentStatus: PAYMENT_STATUS.PAID, paidAt: now },
      },
      { upsert: true, new: true },
    ).catch(() => {})
    return { accepted: false, duplicatePayment: order.paymentStatus === PAYMENT_STATUS.PAID, order }
  }

  if (order.paymentStatus === PAYMENT_STATUS.PAID) {
    await Payment.updateOne(
      { orderId: order._id, paymentStatus: { $ne: PAYMENT_STATUS.PAID } },
      { $set: { paymentStatus: PAYMENT_STATUS.PAID, paidAt: now } },
    )
    return { accepted: false, duplicatePayment: true, order }
  }

  // Payment record: first success stores the event id; later success events do not overwrite it.
  const payment = await Payment.findOneAndUpdate(
    { orderId: order._id },
    {
      $setOnInsert: { orderId: order._id, amount: order.total, currency: order.currency, provider: 'mock' },
      // The paid event becomes this payment's reference event (failed/pending events do not replay).
      $set: { paymentStatus: PAYMENT_STATUS.PAID, paidAt: now, webhookEventId: event.eventId },
    },
    { upsert: true, new: true },
  )
  void payment

  // The one and only automatic transition to ACCEPTED happens here, after the
  // signed provider webhook is verified.
  let accepted = false
  const transitioned = await Order.findOneAndUpdate(
    {
      _id: order._id,
      status: ORDER_STATUS.PLACED,
      paymentStatus: { $ne: PAYMENT_STATUS.PAID },
    },
    {
      $set: { paymentStatus: PAYMENT_STATUS.PAID, status: ORDER_STATUS.ACCEPTED, acceptedAt: now },
      $push: {
        timeline: {
          status: ORDER_STATUS.ACCEPTED,
          at: now,
          byRole: 'system',
          note: 'Payment confirmed by signed provider webhook. Order accepted.',
        },
      },
    },
    { new: true },
  )
  if (transitioned) {
    accepted = true
    order = transitioned
  } else {
    // Paid while already accepted (e.g. out-of-order event): just sync payment flag.
    const fallback = await Order.findOneAndUpdate(
      { _id: order._id, status: { $ne: ORDER_STATUS.CANCELLED } },
      { $set: { paymentStatus: PAYMENT_STATUS.PAID } },
      { new: true },
    )
    if (fallback) order = fallback
  }
  return { accepted, duplicatePayment: false, order }
}

async function markFailed({ order, event, now }) {
  if (order.paymentStatus === PAYMENT_STATUS.PAID) {
    return { accepted: false, ignored: true, order, paymentStatus: PAYMENT_STATUS.PAID }
  }
  await Payment.findOneAndUpdate(
    { orderId: order._id },
    {
      $setOnInsert: { orderId: order._id, amount: order.total, currency: order.currency, provider: 'mock' },
      $set: { paymentStatus: PAYMENT_STATUS.FAILED, webhookEventId: event.eventId },
    },
    { upsert: true, new: true },
  )
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: ORDER_STATUS.PLACED, paymentStatus: { $ne: PAYMENT_STATUS.PAID } },
    {
      $set: { paymentStatus: PAYMENT_STATUS.FAILED },
      $push: {
        timeline: { status: 'PAYMENT_FAILED', at: now, byRole: 'system', note: 'Provider reported a failed payment.' },
      },
    },
    { new: true },
  )
  return { accepted: false, order: updated || order, paymentStatus: PAYMENT_STATUS.FAILED }
}

async function markRefunded({ order, event, now }) {
  await Payment.findOneAndUpdate(
    { orderId: order._id },
    {
      $setOnInsert: { orderId: order._id, amount: order.total, currency: order.currency, provider: 'mock' },
      $set: { paymentStatus: PAYMENT_STATUS.REFUNDED, refundedAt: now },
    },
    { upsert: true, new: true },
  )
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, paymentStatus: PAYMENT_STATUS.PAID },
    {
      $set: { paymentStatus: PAYMENT_STATUS.REFUNDED },
      $push: {
        timeline: { status: 'PAYMENT_REFUNDED', at: now, byRole: 'system', note: 'Provider confirmed the refund.' },
      },
    },
    { new: true },
  )
  return { accepted: false, order: updated || order, paymentStatus: PAYMENT_STATUS.REFUNDED, eventId: event.eventId }
}

/**
 * Verify, de-duplicate and apply a provider webhook.
 * Duplicate event IDs are acknowledged idempotently and never re-applied.
 */
export async function processWebhookEvent({ rawBody, signature, now = new Date() }) {
  verifyWebhookSignature({ rawBody, signature, now })

  let payload
  try {
    payload = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody))
  } catch {
    throw ApiError.badRequest('Webhook body is not valid JSON', 'INVALID_PAYLOAD')
  }
  const event = normalizeWebhookEvent(payload)
  const order = await Order.findById(event.orderId)
  if (!order) throw ApiError.notFound('Order for this webhook was not found', 'ORDER_NOT_FOUND')

  if (event.amount !== null && Math.abs(event.amount - order.total) > 0.009) {
    throw ApiError.badRequest('Webhook amount does not match the order total', 'AMOUNT_MISMATCH')
  }
  if (event.currency && String(event.currency).toUpperCase() !== order.currency.toUpperCase()) {
    throw ApiError.badRequest('Webhook currency does not match the order currency', 'CURRENCY_MISMATCH')
  }

  // Store the processed event id. The unique index is the replay gate.
  try {
    await WebhookEvent.create({ eventId: event.eventId, type: event.type })
  } catch (error) {
    if (error?.code === 11000) {
      const payment = await Payment.findOne({ orderId: order._id })
      return {
        received: true,
        duplicate: true,
        eventId: event.eventId,
        orderId: String(order._id),
        orderStatus: order.status,
        paymentStatus: payment?.paymentStatus || order.paymentStatus,
        accepted: false,
      }
    }
    throw error
  }

  let result
  try {
    if (event.paymentStatus === 'paid') {
      result = await markPaid({ order, event, now })
    } else if (event.paymentStatus === 'failed') {
      result = await markFailed({ order, event, now })
    } else {
      result = await markRefunded({ order, event, now })
    }
  } catch (error) {
    // Allow the provider to retry if processing failed after storing the event id.
    await WebhookEvent.deleteOne({ eventId: event.eventId }).catch(() => {})
    throw error
  }

  const finalOrder = await Order.findById(order._id)
  await publishPaymentUpdate(order._id, event.eventId, event.type)

  return {
    received: true,
    duplicate: Boolean(result.duplicatePayment),
    eventId: event.eventId,
    type: event.type,
    orderId: String(order._id),
    orderStatus: finalOrder?.status,
    paymentStatus: finalOrder?.paymentStatus,
    accepted: Boolean(result.accepted),
  }
}

/**
 * Server-side mock payment provider. The browser sends only an order id; the
 * server builds and signs the provider event with the trusted order amount.
 */
export async function mockCheckout({ orderId, customerId }) {
  const order = await Order.findById(orderId)
  if (!order) throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND')
  if (String(order.customerId) !== String(customerId)) {
    throw ApiError.forbidden('You can only pay for your own order', 'ORDER_FORBIDDEN')
  }
  if (order.status === ORDER_STATUS.CANCELLED) {
    throw ApiError.conflict('Cancelled orders cannot be paid', 'ORDER_CANCELLED')
  }
  if (order.paymentStatus === PAYMENT_STATUS.PAID) {
    return {
      received: true,
      duplicate: true,
      alreadyPaid: true,
      orderId: String(order._id),
      orderStatus: order.status,
      paymentStatus: order.paymentStatus,
      accepted: false,
    }
  }
  const rawBody = JSON.stringify({
    id: `evt_mock_${crypto.randomUUID().replace(/-/g, '')}`,
    type: 'payment.succeeded',
    createdAt: new Date().toISOString(),
    data: {
      orderId: String(order._id),
      amount: order.total,
      currency: order.currency,
      paymentStatus: 'paid',
      method: 'mock',
    },
  })
  const signature = signWebhook(rawBody)
  return processWebhookEvent({ rawBody, signature })
}

export { mongoose }
