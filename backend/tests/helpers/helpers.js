import crypto from 'node:crypto'
import mongoose from 'mongoose'
import supertest from 'supertest'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../../app.js'
import { getDispatchQueue, closeDispatchQueue } from '../../queues/dispatchQueue.js'
import { getRedisClient, closeRedis } from '../../config/redis.js'
import { closeRealtime } from '../../utils/realtime.js'
import { signWebhook } from '../../services/paymentService.js'
import { env } from '../../config/env.js'

export async function setupTestEnv() {
  const mongo = await MongoMemoryServer.create()
  await mongoose.connect(mongo.getUri('tomato_test'))
  const app = createApp()
  const request = supertest(app)
  await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()))
  const redis = await getRedisClient()
  await redis.flushdb()
  return { app, request, mongo }
}

export async function teardownTestEnv(ctx) {
  try {
    await closeDispatchQueue()
  } catch {
    // ignore
  }
  await closeRealtime()
  await closeRedis()
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect()
  if (ctx?.mongo) await ctx.mongo.stop()
}

export function unique(prefix = 't') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`
}

/** Remove all documents but keep collections and indexes. Use with the worker stopped. */
export async function clearDatabase() {
  await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})))
}

export async function createActors(request, overrides = {}) {
  const response = await request.post('/api/eval/actors').send({
    riders: 2,
    restaurants: 1,
    customers: 1,
    near: { lat: 9.9252, lng: 78.1198 },
    rider_capacity: 2,
    ...overrides,
  })
  if (response.status !== 201) {
    throw new Error(`createActors failed: ${response.status} ${JSON.stringify(response.body)}`)
  }
  return response.body
}

export async function getRestaurant(request, restaurantId) {
  const response = await request.get(`/api/restaurants/${restaurantId}`)
  if (response.status !== 200) throw new Error(`getRestaurant failed: ${response.status}`)
  return response.body.restaurant
}

export function auth(token) {
  return { Authorization: `Bearer ${token}` }
}

export async function placeOrder(request, { customerToken, restaurantId, menuItemId, idempotencyKey, quantity = 1, lat = 9.926, lng = 78.12, address = '12 Test Street, Coimbatore' }) {
  const key = idempotencyKey || unique('idem')
  const response = await request
    .post('/api/orders')
    .set(auth(customerToken))
    .set('Idempotency-Key', key)
    .send({
      restaurantId,
      items: [{ menuItemId, quantity }],
      deliveryAddress: address,
      deliveryLocation: { lat, lng },
    })
  return { response, key }
}

export function makeWebhook(payload, { timestamp = Math.floor(Date.now() / 1000), secret = env.WEBHOOK_SECRET } = {}) {
  const raw = typeof payload === 'string' ? payload : JSON.stringify(payload)
  return { raw, signature: signWebhook(raw, timestamp, secret) }
}

export function sendWebhook(request, payload, options = {}) {
  const { raw, signature } = makeWebhook(payload, options)
  return request
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('X-Signature', options.signature || signature)
    .send(raw)
}

export function paymentSucceededPayload(orderId, amount, eventId = `evt_${unique('pay')}`, extra = {}) {
  return {
    id: eventId,
    type: 'payment.succeeded',
    data: { orderId, amount, currency: 'INR', paymentStatus: 'paid', ...extra },
  }
}

export async function markReady(request, restaurantToken, orderId) {
  return request.post(`/api/orders/${orderId}/status`).set(auth(restaurantToken)).send({ status: 'READY' })
}

export async function waitFor(check, { timeout = 6000, interval = 60, label = 'condition' } = {}) {
  const started = Date.now()
  let lastError
  while (Date.now() - started < timeout) {
    try {
      const value = await check()
      if (value) return value
    } catch (error) {
      lastError = error
    }
    await new Promise((resolve) => setTimeout(resolve, interval))
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? `: ${lastError.message}` : ''}`)
}

export async function queueCounts() {
  const queue = await getDispatchQueue()
  const counts = await queue.getJobCounts('waiting', 'delayed', 'active', 'completed', 'failed')
  return counts
}

export async function signedPayment(request, order, eventId) {
  return sendWebhook(request, paymentSucceededPayload(order.id, order.total, eventId))
}
