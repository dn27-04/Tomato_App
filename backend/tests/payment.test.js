import { beforeAll, afterAll, test, expect } from '@jest/globals'
import Order from '../models/Order.js'
import Payment from '../models/Payment.js'
import WebhookEvent from '../models/WebhookEvent.js'
import {
  setupTestEnv,
  teardownTestEnv,
  createActors,
  getRestaurant,
  placeOrder,
  auth,
  unique,
  sendWebhook,
  makeWebhook,
  paymentSucceededPayload,
} from './helpers/helpers.js'

let ctx

beforeAll(async () => {
  ctx = await setupTestEnv()
})

afterAll(async () => {
  await teardownTestEnv(ctx)
})

async function newOrder() {
  const actors = await createActors(ctx.request, { riders: 1, restaurants: 1, customers: 2 })
  const restaurant = await getRestaurant(ctx.request, actors.restaurants[0].id)
  const placed = await placeOrder(ctx.request, {
    customerToken: actors.customers[0].token,
    restaurantId: restaurant.id,
    menuItemId: restaurant.menu[0].id,
    idempotencyKey: unique('pay'),
  })
  expect(placed.response.status).toBe(201)
  return { order: placed.response.body, actors, restaurant }
}

test('valid signed webhook verifies the raw body, marks payment paid and accepts the order once', async () => {
  const { request } = ctx
  const { order } = await newOrder()
  const eventId = `evt_${unique('ok')}`
  const payload = paymentSucceededPayload(order.id, order.total, eventId)

  // Deliberately non-canonical JSON with spaces proves the exact raw bytes are verified.
  const raw = `{ "id": "${eventId}", "type": "payment.succeeded", "data": { "orderId": "${order.id}", "amount": ${order.total}, "currency": "INR", "paymentStatus": "paid" } }`
  const { signature } = makeWebhook(raw)
  const response = await request
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('X-Signature', signature)
    .send(raw)
  expect(response.status).toBe(200)
  expect(response.body.received).toBe(true)
  expect(response.body.duplicate).toBe(false)
  expect(response.body.accepted).toBe(true)
  expect(response.body.orderStatus).toBe('ACCEPTED')
  expect(response.body.paymentStatus).toBe('paid')

  const dbOrder = await Order.findById(order.id)
  expect(dbOrder.status).toBe('ACCEPTED')
  expect(dbOrder.paymentStatus).toBe('paid')
  expect(dbOrder.acceptedAt).toBeTruthy()
  expect(dbOrder.timeline.filter((entry) => entry.status === 'ACCEPTED')).toHaveLength(1)

  const payment = await Payment.findOne({ orderId: order.id })
  expect(payment.paymentStatus).toBe('paid')
  expect(payment.webhookEventId).toBe(eventId)
  expect(payment.amount).toBe(order.total)
  expect(await WebhookEvent.countDocuments({ eventId })).toBe(1)

  // Exact replay: acknowledged, but nothing is applied a second time.
  const replay = await sendWebhook(request, payload)
  expect(replay.status).toBe(200)
  expect(replay.body.duplicate).toBe(true)
  expect(replay.body.accepted).toBe(false)
  const afterReplay = await Order.findById(order.id)
  expect(afterReplay.timeline.filter((entry) => entry.status === 'ACCEPTED')).toHaveLength(1)
  expect((await Payment.findOne({ orderId: order.id })).webhookEventId).toBe(eventId)

  // A different event id reporting the same successful payment is also idempotent.
  const secondEvent = await sendWebhook(request, paymentSucceededPayload(order.id, order.total, `evt_${unique('ok2')}`))
  expect(secondEvent.status).toBe(200)
  expect(secondEvent.body.duplicate).toBe(true)
  expect(secondEvent.body.accepted).toBe(false)
  expect((await Order.findById(order.id)).status).toBe('ACCEPTED')
  expect((await Payment.findOne({ orderId: order.id })).webhookEventId).toBe(eventId)
})

test('forged, missing, malformed and tampered signatures are rejected without changing the order', async () => {
  const { request } = ctx
  const { order } = await newOrder()
  const payload = paymentSucceededPayload(order.id, order.total)

  const wrongSecret = await sendWebhook(request, payload, { secret: 'whsec_wrong_secret' })
  expect(wrongSecret.status).toBe(401)
  expect(wrongSecret.body.error.code).toBe('INVALID_SIGNATURE')

  const { raw, signature } = makeWebhook(payload)
  const tamperedBody = raw.replace('"payment.succeeded"', '"payment.succeeded" ')
  const tampered = await request
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('X-Signature', signature)
    .send(tamperedBody)
  expect(tampered.status).toBe(401)
  expect(tampered.body.error.code).toBe('INVALID_SIGNATURE')

  const missing = await request.post('/api/payments/webhook').set('Content-Type', 'application/json').send(raw)
  expect(missing.status).toBe(400)
  expect(missing.body.error.code).toBe('SIGNATURE_REQUIRED')

  const malformed = await request
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('X-Signature', 'not-a-valid-header')
    .send(raw)
  expect(malformed.status).toBe(400)
  expect(malformed.body.error.code).toBe('INVALID_SIGNATURE_HEADER')

  const orderAfter = await Order.findById(order.id)
  expect(orderAfter.status).toBe('PLACED')
  expect(orderAfter.paymentStatus).toBe('pending')
  expect(await WebhookEvent.countDocuments({ eventId: payload.id })).toBe(0)
})

test('timestamp tolerance rejects stale and far-future webhooks even with a valid HMAC', async () => {
  const { request } = ctx
  const { order } = await newOrder()
  const payload = paymentSucceededPayload(order.id, order.total)

  const staleTimestamp = Math.floor(Date.now() / 1000) - 301
  const stale = await sendWebhook(request, payload, { timestamp: staleTimestamp })
  expect(stale.status).toBe(400)
  expect(stale.body.error.code).toBe('WEBHOOK_TIMESTAMP_INVALID')

  const futureTimestamp = Math.floor(Date.now() / 1000) + 301
  const future = await sendWebhook(request, payload, { timestamp: futureTimestamp })
  expect(future.status).toBe(400)
  expect(future.body.error.code).toBe('WEBHOOK_TIMESTAMP_INVALID')

  const orderAfter = await Order.findById(order.id)
  expect(orderAfter.status).toBe('PLACED')
  expect(orderAfter.paymentStatus).toBe('pending')
})

test('amount mismatch is rejected and the same event id can be retried with the trusted amount', async () => {
  const { request } = ctx
  const { order } = await newOrder()
  const eventId = `evt_${unique('amount')}`

  const wrongAmount = await sendWebhook(request, paymentSucceededPayload(order.id, order.total - 100, eventId))
  expect(wrongAmount.status).toBe(400)
  expect(wrongAmount.body.error.code).toBe('AMOUNT_MISMATCH')
  expect((await Order.findById(order.id)).status).toBe('PLACED')
  expect(await WebhookEvent.countDocuments({ eventId })).toBe(0)

  const corrected = await sendWebhook(request, paymentSucceededPayload(order.id, order.total, eventId))
  expect(corrected.status).toBe(200)
  expect(corrected.body.accepted).toBe(true)
  expect((await Order.findById(order.id)).status).toBe('ACCEPTED')
})

test('failed payment keeps the order PLACED; mock checkout signs a trusted server event', async () => {
  const { request } = ctx
  const { order, actors } = await newOrder()
  const failedEvent = {
    id: `evt_${unique('fail')}`,
    type: 'payment.failed',
    data: { orderId: order.id, amount: order.total, currency: 'INR' },
  }
  const failed = await sendWebhook(request, failedEvent)
  expect(failed.status).toBe(200)
  expect(failed.body.paymentStatus).toBe('failed')
  const afterFail = await Order.findById(order.id)
  expect(afterFail.status).toBe('PLACED')
  expect(afterFail.paymentStatus).toBe('failed')

  const otherCustomer = actors.customers[1].token
  const foreignPay = await request.post('/api/payments/mock-checkout').set(auth(otherCustomer)).send({ orderId: order.id })
  expect(foreignPay.status).toBe(403)
  expect(foreignPay.body.error.code).toBe('ORDER_FORBIDDEN')

  // Client-supplied amount/status must be ignored.
  const paid = await request
    .post('/api/payments/mock-checkout')
    .set(auth(actors.customers[0].token))
    .send({ orderId: order.id, amount: 1, paymentStatus: 'paid', total: 1 })
  expect(paid.status).toBe(200)
  expect(paid.body.accepted).toBe(true)
  const afterPay = await Order.findById(order.id)
  expect(afterPay.status).toBe('ACCEPTED')
  expect(afterPay.paymentStatus).toBe('paid')
  expect(afterPay.total).toBe(order.total)
  const payment = await Payment.findOne({ orderId: order.id })
  expect(payment.amount).toBe(order.total)
  expect(payment.webhookEventId).toMatch(/^evt_mock_/)

  const paidAgain = await request.post('/api/payments/mock-checkout').set(auth(actors.customers[0].token)).send({ orderId: order.id })
  expect(paidAgain.status).toBe(200)
  expect(paidAgain.body.alreadyPaid).toBe(true)
  expect(afterPay.timeline.filter((entry) => entry.status === 'ACCEPTED')).toHaveLength(1)
})
