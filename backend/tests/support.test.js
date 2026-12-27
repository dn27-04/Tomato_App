import { beforeAll, afterAll, afterEach, test, expect } from '@jest/globals'
import Order from '../models/Order.js'
import Rider from '../models/Rider.js'
import User from '../models/User.js'
import { setGeminiGeneratorForTests, resetGeminiGeneratorForTests } from '../services/geminiService.js'
import {
  setupTestEnv,
  teardownTestEnv,
  createActors,
  getRestaurant,
  placeOrder,
  auth,
  unique,
  sendWebhook,
  paymentSucceededPayload,
  markReady,
} from './helpers/helpers.js'

let ctx

beforeAll(async () => {
  ctx = await setupTestEnv()
})

afterEach(() => {
  resetGeminiGeneratorForTests()
})

afterAll(async () => {
  resetGeminiGeneratorForTests()
  await teardownTestEnv(ctx)
})

async function buildSupportScenario() {
  const { request } = ctx
  const actors = await createActors(request, { riders: 1, restaurants: 1, customers: 2, rider_capacity: 1 })
  const restaurant = await getRestaurant(request, actors.restaurants[0].id)
  const placed = await placeOrder(request, {
    customerToken: actors.customers[0].token,
    restaurantId: restaurant.id,
    menuItemId: restaurant.menu[0].id,
    idempotencyKey: unique('support'),
    quantity: 1,
  })
  const order = placed.response.body
  await sendWebhook(request, paymentSucceededPayload(order.id, order.total))
  const ready = await markReady(request, actors.restaurants[0].token, order.id)
  expect(ready.status).toBe(200)

  // Assign the eval rider through the real atomic claim shape (no worker needed here).
  const riderId = actors.riders[0].id
  const lat = 9.9275
  const lng = 78.1215
  await Rider.updateOne(
    { _id: riderId },
    {
      $set: {
        currentLocation: { type: 'Point', coordinates: [lng, lat] },
        lastLocationUpdate: new Date(),
        availability: 'online',
        activeOrders: 1,
      },
    },
  )
  await Order.updateOne({ _id: order.id }, { $set: { riderId, assignedAt: new Date(), dispatchStatus: 'assigned' } })
  const adminEmail = `support-admin-${unique('a')}@tomato.com`
  await User.create({ name: 'Support Admin', email: adminEmail, password: 'Admin@12345', role: 'admin' })
  const adminLogin = await request.post('/api/auth/admin/login').send({ email: adminEmail, password: 'Admin@12345' })
  return {
    actors,
    order,
    riderId,
    lat,
    lng,
    customerToken: actors.customers[0].token,
    otherCustomerToken: actors.customers[1].token,
    adminToken: adminLogin.body.token,
  }
}

test('Gemini support receives only verified tool data and never invents unavailable facts', async () => {
  const { request } = ctx
  const scenario = await buildSupportScenario()
  let captured = null
  let callCount = 0
  setGeminiGeneratorForTests(async (args) => {
    captured = args
    callCount += 1
    return 'Order is READY. Your rider is on the way to the restaurant. The arrival time is an estimate.'
  })

  const response = await request
    .post('/api/support/ask')
    .set(auth(scenario.customerToken))
    .send({ question: 'Where is my order?' })
  expect(response.status).toBe(200)
  expect(response.body.source).toBe('gemini-mock')
  expect(response.body.grounded).toBe(true)
  expect(response.body.answer).toContain('estimate')
  expect(response.body.toolsUsed).toEqual(
    expect.arrayContaining([
      'resolveCustomerOrder',
      'getOrderDetails(orderId, customerId)',
      'getRiderLocation(orderId)',
      'getOrderTimeline(orderId)',
      'calculateDeliveryETA(orderId)',
    ]),
  )
  expect(response.body.data).toMatchObject({
    orderId: scenario.order.id,
    status: 'READY',
    riderAssigned: true,
    riderName: 'Eval Rider 1',
    riderLocationAvailable: true,
    etaIsEstimate: true,
  })
  expect(callCount).toBe(1)

  // The model prompt must contain the real order status, rider and coordinates.
  expect(captured.system).toContain('NEVER invent an order status')
  expect(captured.system).toContain('ETA is an estimate')
  expect(captured.user).toContain(scenario.order.id)
  expect(captured.user).toContain('"status": "READY"')
  expect(captured.user).toContain('"riderName": "Eval Rider 1"')
  expect(captured.user).toContain(String(scenario.lat))
  expect(captured.user).toContain(String(scenario.lng))
  expect(captured.user).toContain('"riderAssigned": true')

  // Another customer cannot use the same order id: ownership is enforced before Gemini.
  const foreign = await request
    .post('/api/support/ask')
    .set(auth(scenario.otherCustomerToken))
    .send({ question: 'Where is my order?', orderId: scenario.order.id })
  expect(foreign.status).toBe(404)
  expect(foreign.body.error.code).toBe('ORDER_NOT_FOUND')
  expect(callCount).toBe(1)

  // Stale rider location is marked unavailable in the tool result, not guessed.
  await Rider.updateOne({ _id: scenario.riderId }, { $set: { lastLocationUpdate: new Date(Date.now() - 120000) } })
  const stale = await request
    .post('/api/support/ask')
    .set(auth(scenario.customerToken))
    .send({ question: 'Where is my rider?' })
  expect(stale.status).toBe(200)
  expect(stale.body.data.riderLocationAvailable).toBe(false)
  expect(stale.body.data.riderDistanceKm).toBeNull()
  expect(captured.user).toContain('"available": false')
  expect(captured.user).toContain('cannot be retrieved right now')
})

test('support handles customers without orders and unconfigured Gemini with grounded fallback replies', async () => {
  const { request } = ctx
  const capacity = await createActors(request, { riders: 1, restaurants: 1, customers: 3 })
  const empty = await request.post('/api/support/ask').set(auth(capacity.customers[2].token)).send({ question: 'Where is my order?' })
  expect(empty.status).toBe(200)
  expect(empty.body.source).toBe('tool-fallback')
  expect(empty.body.data).toBeNull()
  expect(empty.body.answer).toContain('do not have any orders')

  const scenario = await buildSupportScenario()
  let called = false
  setGeminiGeneratorForTests(async () => {
    called = true
    throw new Error('Gemini quota exceeded')
  })
  const fallback = await request
    .post('/api/support/ask')
    .set(auth(scenario.customerToken))
    .send({ question: 'What is my estimated delivery time?' })
  expect(fallback.status).toBe(200)
  expect(called).toBe(true)
  expect(fallback.body.source).toBe('tool-fallback')
  expect(fallback.body.grounded).toBe(true)
  expect(fallback.body.answer).toContain('READY')
  expect(fallback.body.answer.toLowerCase()).toContain('estimate')
  expect(fallback.body.notice).toContain('verified order data')

  // No Gemini key in tests: deterministic answer with actual rider acceptance time.
  resetGeminiGeneratorForTests()
  const noKey = await request
    .post('/api/support/ask')
    .set(auth(scenario.customerToken))
    .send({ question: 'Has my rider accepted the order?' })
  expect(noKey.status).toBe(200)
  expect(noKey.body.source).toBe('tool-fallback')
  expect(noKey.body.data.riderAssigned).toBe(true)
  expect(noKey.body.answer).toContain('Eval Rider 1')
  expect(noKey.body.answer).toContain('READY')
})

test('AI Operations classifies delay reasons from actual operational data and stores results', async () => {
  const { request } = ctx
  const scenario = await buildSupportScenario()
  const now = Date.now()
  // Make it a clear restaurant preparation delay: 45 min prep against a 15 min target.
  await Order.updateOne(
    { _id: scenario.order.id },
    {
      $set: {
        acceptedAt: new Date(now - 70 * 60000),
        readyAt: new Date(now - 25 * 60000),
        assignedAt: new Date(now - 24 * 60000),
        estimatedDeliveryTime: new Date(now - 20 * 60000),
        dispatchAttempts: 0,
      },
    },
  )

  let classificationPrompt = null
  setGeminiGeneratorForTests(async (args) => {
    classificationPrompt = args
    return JSON.stringify({
      classifications: [
        { orderId: scenario.order.id, reason: 'Restaurant preparation delay', confidence: 0.93, explanation: 'Preparation took 45 minutes against a 15 minute target.' },
      ],
    })
  })
  const classified = await request.post('/api/admin/ai/classify').set(auth(scenario.adminToken)).send({})
  expect(classified.status).toBe(200)
  expect(classified.body.processed).toBeGreaterThanOrEqual(1)
  expect(classificationPrompt.user).toContain(scenario.order.id)
  expect(classificationPrompt.user).toContain('"prepMinutes": 45')
  expect(classificationPrompt.user).toContain('"paymentStatus": "paid"')
  expect(classificationPrompt.responseMimeType).toBe('application/json')

  const operations = await request.get('/api/admin/ai/operations').set(auth(scenario.adminToken))
  expect(operations.status).toBe(200)
  expect(operations.body.provider).toBe('gemini')
  const stored = operations.body.classifications.find((item) => item.orderId === scenario.order.id)
  expect(stored).toBeTruthy()
  expect(stored.reason).toBe('Restaurant preparation delay')
  expect(stored.confidence).toBeCloseTo(0.93, 2)
  expect(stored.source).toBe('gemini')
  expect(operations.body.summary.byReason['Restaurant preparation delay']).toBeGreaterThanOrEqual(1)
  expect(operations.body.history).toHaveLength(7)

  // With no Gemini key, the same operational record gets a deterministic valid category.
  resetGeminiGeneratorForTests()
  const fallbackRun = await request.post('/api/admin/ai/classify').set(auth(scenario.adminToken)).send({})
  expect(fallbackRun.status).toBe(200)
  expect(fallbackRun.body.source).toBe('fallback')
  expect(fallbackRun.body.classifications[0].source).toBe('fallback')
  expect(fallbackRun.body.classifications[0].reason).toBe('Restaurant preparation delay')
  expect(operations.body.classifications.every((item) => item.confidence >= 0 && item.confidence <= 1)).toBe(true)
})
