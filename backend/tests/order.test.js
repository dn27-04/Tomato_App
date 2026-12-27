import { beforeAll, afterAll, test, expect } from '@jest/globals'
import http from 'node:http'
import { Server } from 'socket.io'
import { io as ioClient } from 'socket.io-client'
import Order from '../models/Order.js'
import Payment from '../models/Payment.js'
import User from '../models/User.js'
import { setupTrackingSocket } from '../sockets/trackingSocket.js'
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
  queueCounts,
} from './helpers/helpers.js'

let ctx

beforeAll(async () => {
  ctx = await setupTestEnv()
})

afterAll(async () => {
  await teardownTestEnv(ctx)
})

async function actorsWithMenu(overrides = {}) {
  const actors = await createActors(ctx.request, { riders: 1, restaurants: 1, customers: 1, rider_capacity: 1, ...overrides })
  const restaurant = await getRestaurant(ctx.request, actors.restaurants[0].id)
  return { actors, restaurant, menuItemId: restaurant.menu[0].id, customerToken: actors.customers[0].token, restaurantToken: actors.restaurants[0].token }
}

async function paidOrder(setup) {
  const { response, key } = await placeOrder(ctx.request, {
    customerToken: setup.customerToken,
    restaurantId: setup.restaurant.id,
    menuItemId: setup.menuItemId,
    idempotencyKey: unique('paid'),
  })
  expect(response.status).toBe(201)
  const order = response.body
  const webhook = await sendWebhook(ctx.request, paymentSucceededPayload(order.id, order.total))
  expect(webhook.status).toBe(200)
  expect(webhook.body.accepted).toBe(true)
  return { order, key }
}

test('POST /api/orders prices on the server and prevents duplicates with Idempotency-Key', async () => {
  const { request } = ctx
  const setup = await actorsWithMenu()
  const { restaurant, menuItemId, customerToken } = setup
  const key = unique('idem')

  const first = await placeOrder(request, {
    customerToken,
    restaurantId: restaurant.id,
    menuItemId,
    idempotencyKey: key,
    quantity: 2,
  })
  expect(first.response.status).toBe(201)
  expect(first.response.body.id).toBeTruthy()
  expect(first.response.body.status).toBe('PLACED')
  expect(typeof first.response.body.total).toBe('number')
  expect(first.response.body.order.id).toBe(first.response.body.id)

  const menuItem = restaurant.menu.find((item) => item.id === menuItemId)
  const expectedSubtotal = menuItem.price * 2
  const expectedTax = Math.round(expectedSubtotal * 0.05 * 100) / 100
  expect(first.response.body.total).toBeCloseTo(expectedSubtotal + 29 + expectedTax, 2)

  // Same key, different payload: the original order is returned, not a new one.
  const replay = await request
    .post('/api/orders')
    .set(auth(customerToken))
    .set('Idempotency-Key', key)
    .send({
      restaurantId: restaurant.id,
      items: [{ menuItemId, quantity: 5 }],
      deliveryAddress: 'A different address that must be ignored',
      deliveryLocation: { lat: 9.93, lng: 78.13 },
      total: 1,
    })
  expect(replay.status).toBe(200)
  expect(replay.body.idempotentReplay).toBe(true)
  expect(replay.body.id).toBe(first.response.body.id)
  expect(replay.body.total).toBe(first.response.body.total)
  expect(replay.body.order.items[0].quantity).toBe(2)

  // Concurrent duplicate requests with a fresh key still produce one order.
  const concurrentKey = unique('race')
  const payload = {
    restaurantId: restaurant.id,
    items: [{ menuItemId, quantity: 1 }],
    deliveryAddress: '12 Race Course Road, Coimbatore',
    deliveryLocation: { lat: 9.926, lng: 78.12 },
  }
  const [a, b] = await Promise.all([
    request.post('/api/orders').set(auth(customerToken)).set('Idempotency-Key', concurrentKey).send(payload),
    request.post('/api/orders').set(auth(customerToken)).set('Idempotency-Key', concurrentKey).send(payload),
  ])
  expect([a.status, b.status].sort()).toEqual([200, 201])
  expect(a.body.id).toBe(b.body.id)
  expect(await Order.countDocuments({ customerId: a.body.order.customerId, idempotencyKey: concurrentKey })).toBe(1)

  const missingKey = await request.post('/api/orders').set(auth(customerToken)).send(payload)
  expect(missingKey.status).toBe(400)
  expect(missingKey.body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED')

  // Another customer can reuse the same key for their own order.
  const otherCustomer = await createActors(request, { riders: 1, restaurants: 1, customers: 1 })
  const other = await placeOrder(request, {
    customerToken: otherCustomer.customers[0].token,
    restaurantId: restaurant.id,
    menuItemId,
    idempotencyKey: key,
  })
  expect(other.response.status).toBe(201)
  expect(other.response.body.id).not.toBe(first.response.body.id)
})

test('order state machine requires payment and rejects illegal transitions', async () => {
  const { request } = ctx
  const setup = await actorsWithMenu()
  const { response } = await placeOrder(request, {
    customerToken: setup.customerToken,
    restaurantId: setup.restaurant.id,
    menuItemId: setup.menuItemId,
    idempotencyKey: unique('sm'),
  })
  const order = response.body

  const skipToReady = await markReady(request, setup.restaurantToken, order.id)
  expect(skipToReady.status).toBe(409)
  expect(skipToReady.body.error.code).toBe('ILLEGAL_TRANSITION')

  const acceptUnpaid = await request
    .post(`/api/orders/${order.id}/status`)
    .set(auth(setup.restaurantToken))
    .send({ status: 'ACCEPTED' })
  expect(acceptUnpaid.status).toBe(409)
  expect(acceptUnpaid.body.error.code).toBe('PAYMENT_REQUIRED')

  const customerCannotAccept = await request
    .post(`/api/orders/${order.id}/status`)
    .set(auth(setup.customerToken))
    .send({ status: 'ACCEPTED' })
  expect(customerCannotAccept.status).toBe(403)
  expect(customerCannotAccept.body.error.code).toBe('ORDER_FORBIDDEN')

  const paid = await sendWebhook(request, paymentSucceededPayload(order.id, order.total))
  expect(paid.status).toBe(200)
  expect(paid.body.accepted).toBe(true)
  expect(paid.body.orderStatus).toBe('ACCEPTED')

  const fresh = await request.get(`/api/orders/${order.id}`).set(auth(setup.customerToken))
  expect(fresh.body.status).toBe('ACCEPTED')
  expect(fresh.body.order.paymentStatus).toBe('paid')
  expect(fresh.body.order.acceptedAt).toBeTruthy()

  // ACCEPTED -> ACCEPTED and ACCEPTED -> DELIVERED are not legal edges.
  const repeatAccept = await request
    .post(`/api/orders/${order.id}/status`)
    .set(auth(setup.restaurantToken))
    .send({ status: 'ACCEPTED' })
  expect(repeatAccept.status).toBe(409)
  expect(repeatAccept.body.error.code).toBe('ILLEGAL_TRANSITION')

  const skipPickup = await request
    .post(`/api/orders/${order.id}/status`)
    .set(auth(setup.restaurantToken))
    .send({ status: 'DELIVERED' })
  expect(skipPickup.status).toBe(409)
  expect(skipPickup.body.error.code).toBe('ILLEGAL_TRANSITION')

  const ready = await markReady(request, setup.restaurantToken, order.id)
  expect(ready.status).toBe(200)
  expect(ready.body.status).toBe('READY')

  const statusAfterReady = await Order.findById(order.id)
  expect(statusAfterReady.riderId).toBeNull()
  expect(statusAfterReady.dispatchStatus).toBe('waiting')
  // HTTP marked READY and enqueued only. No worker runs in this test file.
  const counts = await queueCounts()
  expect((counts.waiting || 0) + (counts.active || 0)).toBeGreaterThanOrEqual(1)

  const backward = await request
    .post(`/api/orders/${order.id}/status`)
    .set(auth(setup.restaurantToken))
    .send({ status: 'ACCEPTED' })
  expect(backward.status).toBe(409)
  expect(backward.body.error.code).toBe('ILLEGAL_TRANSITION')

  // A customer cannot read another customer's order.
  const other = await createActors(request, { riders: 1, restaurants: 1, customers: 1 })
  const foreignRead = await request.get(`/api/orders/${order.id}`).set(auth(other.customers[0].token))
  expect(foreignRead.status).toBe(403)
  expect(foreignRead.body.error.code).toBe('ORDER_FORBIDDEN')
})

test('cancellation rules refund paid orders and block cancelling delivered orders', async () => {
  const { request } = ctx
  const setup = await actorsWithMenu()
  const { order } = await paidOrder(setup)

  const customerCancel = await request
    .post(`/api/orders/${order.id}/cancel`)
    .set(auth(setup.customerToken))
    .send({ reason: 'Changed my mind' })
  expect(customerCancel.status).toBe(200)
  expect(customerCancel.body.status).toBe('CANCELLED')
  expect(customerCancel.body.order.paymentStatus).toBe('refunded')
  const payment = await Payment.findOne({ orderId: order.id })
  expect(payment.paymentStatus).toBe('refunded')

  const again = await request.post(`/api/orders/${order.id}/status`).set(auth(setup.customerToken)).send({ status: 'CANCELLED' })
  expect(again.status).toBe(409)
  expect(again.body.error.code).toBe('ILLEGAL_TRANSITION')

  // Restaurant can cancel an ACCEPTED (paid) order.
  const second = await paidOrder(setup)
  const restaurantCancel = await request
    .post(`/api/orders/${second.order.id}/status`)
    .set(auth(setup.restaurantToken))
    .send({ status: 'CANCELLED', reason: 'Kitchen closed early' })
  expect(restaurantCancel.status).toBe(200)
  expect(restaurantCancel.body.status).toBe('CANCELLED')

  // Admin cannot cancel a delivered order. Build the historical state directly.
  const third = await paidOrder(setup)
  await Order.updateOne(
    { _id: third.order.id },
    { $set: { status: 'DELIVERED', pickedUpAt: new Date(), deliveredAt: new Date() } },
  )
  const adminEmail = `${unique('canceladmin')}@tomato.com`
  await User.create({ name: 'Cancel Admin', email: adminEmail, password: 'Admin@12345', role: 'admin' })
  const adminLogin = await request.post('/api/auth/admin/login').send({ email: adminEmail, password: 'Admin@12345' })
  for (const token of [adminLogin.body.token, setup.customerToken, setup.restaurantToken]) {
    const blocked = await request.post(`/api/orders/${third.order.id}/status`).set(auth(token)).send({ status: 'CANCELLED' })
    expect(blocked.status).toBe(409)
    expect(['CANCELLATION_NOT_ALLOWED', 'ILLEGAL_TRANSITION']).toContain(blocked.body.error.code)
  }
  const stillDelivered = await Order.findById(third.order.id)
  expect(stillDelivered.status).toBe('DELIVERED')
})

test('tracking snapshot validates ownership and Socket.IO subscriptions enforce the same rule', async () => {
  const { request } = ctx
  const setup = await actorsWithMenu()
  const outsider = await createActors(request, { riders: 1, restaurants: 1, customers: 1 })
  const { response } = await placeOrder(request, {
    customerToken: setup.customerToken,
    restaurantId: setup.restaurant.id,
    menuItemId: setup.menuItemId,
    idempotencyKey: unique('track'),
  })
  const orderId = response.body.id

  const own = await request.get(`/api/orders/${orderId}/track`).set(auth(setup.customerToken))
  expect(own.status).toBe(200)
  expect(own.body.orderId).toBe(orderId)
  expect(own.body.status).toBe('PLACED')
  expect(own.body.etaIsEstimate).toBe(true)
  expect(own.body.etaNote).toContain('Estimate only')
  expect(own.body.restaurantLocation).toBeTruthy()
  expect(own.body.customerLocation).toBeTruthy()
  expect(Array.isArray(own.body.route)).toBe(true)

  const restaurantView = await request.get(`/api/orders/${orderId}/track`).set(auth(setup.restaurantToken))
  expect(restaurantView.status).toBe(200)

  const foreignCustomer = await request.get(`/api/orders/${orderId}/track`).set(auth(outsider.customers[0].token))
  expect(foreignCustomer.status).toBe(403)
  expect(foreignCustomer.body.error.code).toBe('TRACKING_FORBIDDEN')

  const foreignRestaurant = await request.get(`/api/orders/${orderId}/track`).set(auth(outsider.restaurants[0].token))
  expect(foreignRestaurant.status).toBe(403)
  expect(foreignRestaurant.body.error.code).toBe('TRACKING_FORBIDDEN')

  const unauthenticated = await request.get(`/api/orders/${orderId}/track`)
  expect(unauthenticated.status).toBe(401)

  // Real Socket.IO handshake + subscription authorization.
  const server = http.createServer(ctx.app)
  const io = new Server(server)
  setupTrackingSocket(io)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const connect = (token) =>
    new Promise((resolve, reject) => {
      const client = ioClient(`http://127.0.0.1:${port}`, {
        transports: ['websocket'],
        auth: { token },
        reconnection: false,
        timeout: 3000,
      })
      client.once('connect', () => resolve(client))
      client.once('connect_error', reject)
    })
  const emitAck = (client, event, payload) => new Promise((resolve) => client.emit(event, payload, resolve))

  const allowed = await connect(setup.customerToken)
  const allowedAck = await emitAck(allowed, 'track:subscribe', { orderId })
  expect(allowedAck.success).toBe(true)
  expect(allowedAck.data.orderId).toBe(orderId)
  allowed.close()

  const denied = await connect(outsider.customers[0].token)
  const deniedAck = await emitAck(denied, 'track:subscribe', { orderId })
  expect(deniedAck.success).toBe(false)
  expect(deniedAck.error.code).toBe('TRACKING_FORBIDDEN')
  denied.close()

  await new Promise((resolve) => io.close(resolve))
  await new Promise((resolve) => server.close(resolve))
})
