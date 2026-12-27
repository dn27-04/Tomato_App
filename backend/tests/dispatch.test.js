import { beforeAll, afterAll, beforeEach, afterEach, test, expect } from '@jest/globals'
import Order from '../models/Order.js'
import Rider from '../models/Rider.js'
import RiderOffer from '../models/RiderOffer.js'
import { env } from '../config/env.js'
import { getDispatchQueue } from '../queues/dispatchQueue.js'
import { closeRedis, getRedisClient } from '../config/redis.js'
import { sweepSilentRiders } from '../services/locationService.js'
import { createDispatchWorker, closeDispatchWorker } from '../workers/dispatchWorker.js'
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
  waitFor,
  queueCounts,
  clearDatabase,
} from './helpers/helpers.js'

let ctx
let worker = null
const ORIGINAL_EXPIRY = env.OFFER_EXPIRY_SECONDS

beforeAll(async () => {
  ctx = await setupTestEnv()
})

beforeEach(async () => {
  if (worker) {
    await closeDispatchWorker(worker)
    worker = null
  }
  env.OFFER_EXPIRY_SECONDS = ORIGINAL_EXPIRY
  const queue = await getDispatchQueue()
  await queue.obliterate({ force: true }).catch(() => {})
  const redis = await getRedisClient()
  await redis.flushdb()
  // Every dispatch test starts with a clean city: no leftover online riders or orders.
  await clearDatabase()
})

afterEach(async () => {
  env.OFFER_EXPIRY_SECONDS = ORIGINAL_EXPIRY
  if (worker) {
    await closeDispatchWorker(worker)
    worker = null
  }
})

afterAll(async () => {
  if (worker) await closeDispatchWorker(worker)
  await teardownTestEnv(ctx)
})

async function startWorker() {
  worker = await createDispatchWorker({ concurrency: 8 })
  await worker.waitUntilReady()
  return worker
}

async function makeSetup({ riders = 2, capacity = 1, customers = 2 } = {}) {
  const { request } = ctx
  const actors = await createActors(request, { riders, restaurants: 1, customers, rider_capacity: capacity })
  const restaurant = await getRestaurant(request, actors.restaurants[0].id)
  return { request, actors, restaurant, menuItemId: restaurant.menu[0].id, customerToken: actors.customers[0].token, restaurantToken: actors.restaurants[0].token }
}

async function pingRider(setup, riderIndex, lat, lng) {
  const rider = setup.actors.riders[riderIndex]
  const response = await setup.request
    .post(`/api/riders/${rider.id}/location`)
    .set(auth(rider.token))
    .send({ latitude: lat, longitude: lng, timestamp: new Date().toISOString() })
  expect(response.status).toBe(200)
  return response
}

async function createPaidOrder(setup, { customerIndex = 0 } = {}) {
  const placed = await placeOrder(setup.request, {
    customerToken: setup.actors.customers[customerIndex].token,
    restaurantId: setup.restaurant.id,
    menuItemId: setup.menuItemId,
    idempotencyKey: unique('disp'),
  })
  expect(placed.response.status).toBe(201)
  const order = placed.response.body
  const paid = await sendWebhook(setup.request, paymentSucceededPayload(order.id, order.total))
  expect(paid.status).toBe(200)
  expect(paid.body.accepted).toBe(true)
  return (await setup.request.get(`/api/orders/${order.id}`).set(auth(setup.actors.customers[customerIndex].token))).body
}

async function placeReadyOrder(setup, options = {}) {
  const order = await createPaidOrder(setup, options)
  const ready = await markReady(setup.request, setup.restaurantToken, order.id)
  expect(ready.status).toBe(200)
  return ready.body.order
}

async function acceptOffer(setup, riderIndex, offerId) {
  const rider = setup.actors.riders[riderIndex]
  return setup.request.post(`/api/riders/${rider.id}/offers/${offerId}/accept`).set(auth(rider.token)).send({})
}

async function getOffers(setup, riderIndex) {
  const rider = setup.actors.riders[riderIndex]
  const response = await setup.request.get(`/api/riders/${rider.id}/offers`).set(auth(rider.token))
  expect(response.status).toBe(200)
  return response.body.offers
}

test('rider location pings are validated, stored with 2dsphere and silent riders go offline after 60s', async () => {
  const { request } = ctx
  const setup = await makeSetup({ riders: 2, capacity: 1, customers: 1 })
  const [riderA, riderB] = setup.actors.riders

  const me = await request.get('/api/riders/me').set(auth(riderA.token))
  expect(me.status).toBe(200)
  expect(me.body.rider.id).toBe(riderA.id)
  expect(me.body.stats.availableCapacity).toBe(1)

  const ping = await pingRider(setup, 0, 9.931, 78.124)
  expect(ping.body.location).toEqual({ latitude: 9.931, longitude: 78.124 })
  const stored = await Rider.findById(riderA.id)
  expect(stored.currentLocation.coordinates).toEqual([78.124, 9.931])
  expect(Date.now() - new Date(stored.lastLocationUpdate).getTime()).toBeLessThan(3000)
  expect(stored.availability).toBe('online')

  const bad = await request
    .post(`/api/riders/${riderA.id}/location`)
    .set(auth(riderA.token))
    .send({ latitude: 120, longitude: 78.124 })
  expect(bad.status).toBe(400)
  expect(bad.body.error.code).toBe('VALIDATION_ERROR')

  const foreign = await request
    .post(`/api/riders/${riderA.id}/location`)
    .set(auth(riderB.token))
    .send({ latitude: 9.93, longitude: 78.12 })
  expect(foreign.status).toBe(403)
  expect(foreign.body.error.code).toBe('RIDER_FORBIDDEN')

  // 61 seconds without a ping: A becomes silent, B just pinged and stays online.
  await pingRider(setup, 1, 9.93, 78.13)
  await Rider.updateOne({ _id: riderA.id }, { $set: { lastLocationUpdate: new Date(Date.now() - 61000) } })
  const swept = await sweepSilentRiders()
  expect(swept.modifiedCount).toBeGreaterThanOrEqual(1)
  expect((await Rider.findById(riderA.id)).availability).toBe('offline')
  expect((await Rider.findById(riderB.id)).availability).toBe('online')

  const onlineWithoutLocation = await request
    .patch('/api/riders/me/availability')
    .set(auth(riderA.token))
    .send({ availability: 'online' })
  expect(onlineWithoutLocation.status).toBe(400)
  expect(onlineWithoutLocation.body.error.code).toBe('LOCATION_REQUIRED')

  const onlineWithLocation = await request
    .patch('/api/riders/me/availability')
    .set(auth(riderA.token))
    .send({ availability: 'online', latitude: 9.932, longitude: 78.125 })
  expect(onlineWithLocation.status).toBe(200)
  expect(onlineWithLocation.body.rider.availability).toBe('online')
  expect(onlineWithLocation.body.rider.effectiveStatus).toBe('available')
})

test('READY only enqueues; the worker offers the nearest rider; accept, pickup and delivery update capacity', async () => {
  const { request } = ctx
  const setup = await makeSetup({ riders: 2, capacity: 1, customers: 1 })
  const { restaurant } = setup
  const [farRider, nearRider] = setup.actors.riders

  // Place the far rider ~0.9 km away and the near rider ~0.12 km from the restaurant.
  await pingRider(setup, 0, restaurant.location.lat + 0.008, restaurant.location.lng)
  await pingRider(setup, 1, restaurant.location.lat + 0.001, restaurant.location.lng)

  const order = await createPaidOrder(setup)
  const ready = await markReady(request, setup.restaurantToken, order.id)
  expect(ready.status).toBe(200)
  expect(ready.body.status).toBe('READY')

  // Worker is intentionally stopped: the HTTP request must not dispatch.
  await new Promise((resolve) => setTimeout(resolve, 250))
  const beforeWorker = await Order.findById(order.id)
  expect(beforeWorker.riderId).toBeNull()
  expect(beforeWorker.dispatchStatus).toBe('waiting')
  expect(await RiderOffer.countDocuments({ orderId: order.id })).toBe(0)
  const queued = await queueCounts()
  expect((queued.waiting || 0) + (queued.active || 0)).toBeGreaterThanOrEqual(1)

  await startWorker()

  const offerDoc = await waitFor(
    () => RiderOffer.findOne({ orderId: order.id, status: 'pending' }).lean(),
    { label: 'first dispatch offer' },
  )
  expect(String(offerDoc.riderId)).toBe(nearRider.id)

  const nearOffers = await getOffers(setup, 1)
  expect(nearOffers).toHaveLength(1)
  expect(nearOffers[0].offer_id).toBe(String(offerDoc._id))
  expect(nearOffers[0].order_id).toBe(order.id)
  expect(nearOffers[0].restaurant.id).toBe(restaurant.id)
  expect(nearOffers[0].deliveryAddress).toBeTruthy()
  expect(nearOffers[0].secondsRemaining).toBeGreaterThan(0)
  expect(nearOffers[0].etaMinutes).toBeGreaterThan(0)
  expect(await getOffers(setup, 0)).toHaveLength(0)

  // Another rider cannot accept this offer.
  const stolen = await acceptOffer(setup, 0, nearOffers[0].offer_id)
  expect(stolen.status).toBe(403)
  expect(stolen.body.error.code).toBe('OFFER_FORBIDDEN')

  const accepted = await acceptOffer(setup, 1, nearOffers[0].offer_id)
  expect(accepted.status).toBe(200)
  expect(accepted.body.alreadyAccepted).toBe(false)
  expect(accepted.body.order_id).toBe(order.id)
  expect(accepted.body.status).toBe('READY')
  expect(accepted.body.order.riderId).toBe(nearRider.id)
  expect(accepted.body.order.rider.name).toBe('Eval Rider 2')

  let dbOrder = await Order.findById(order.id)
  expect(String(dbOrder.riderId)).toBe(nearRider.id)
  expect(dbOrder.dispatchStatus).toBe('assigned')
  expect((await Rider.findById(nearRider.id)).activeOrders).toBe(1)
  expect((await Rider.findById(farRider.id)).activeOrders).toBe(0)

  // Repeating the accept is idempotent: no extra capacity is consumed.
  const again = await acceptOffer(setup, 1, nearOffers[0].offer_id)
  expect(again.status).toBe(200)
  expect(again.body.alreadyAccepted).toBe(true)
  expect((await Rider.findById(nearRider.id)).activeOrders).toBe(1)
  expect(await RiderOffer.countDocuments({ orderId: order.id, status: 'accepted' })).toBe(1)

  // Duplicate dispatch jobs for an assigned order are harmless.
  const { enqueueDispatch } = await import('../queues/dispatchQueue.js')
  await Promise.all([enqueueDispatch(order.id), enqueueDispatch(order.id)])
  await new Promise((resolve) => setTimeout(resolve, 250))
  expect(await RiderOffer.countDocuments({ orderId: order.id })).toBe(1)

  const customerToken = setup.customerToken
  const farCannotPickup = await request
    .post(`/api/orders/${order.id}/status`)
    .set(auth(farRider.token))
    .send({ status: 'PICKED_UP' })
  expect(farCannotPickup.status).toBe(403)

  const restaurantCannotPickup = await request
    .post(`/api/orders/${order.id}/status`)
    .set(auth(setup.restaurantToken))
    .send({ status: 'PICKED_UP' })
  expect(restaurantCannotPickup.status).toBe(403)

  const pickedUp = await request
    .post(`/api/orders/${order.id}/status`)
    .set(auth(nearRider.token))
    .send({ status: 'PICKED_UP' })
  expect(pickedUp.status).toBe(200)
  expect(pickedUp.body.status).toBe('PICKED_UP')

  const customerCannotDeliver = await request
    .post(`/api/orders/${order.id}/status`)
    .set(auth(customerToken))
    .send({ status: 'DELIVERED' })
  expect(customerCannotDeliver.status).toBe(403)

  const tracking = await request.get(`/api/orders/${order.id}/track`).set(auth(customerToken))
  expect(tracking.status).toBe(200)
  expect(tracking.body.status).toBe('PICKED_UP')
  expect(tracking.body.riderLocation).toBeTruthy()
  expect(tracking.body.route.length).toBeGreaterThanOrEqual(2)
  expect(tracking.body.etaIsEstimate).toBe(true)

  const delivered = await request
    .post(`/api/orders/${order.id}/status`)
    .set(auth(nearRider.token))
    .send({ status: 'DELIVERED' })
  expect(delivered.status).toBe(200)
  expect(delivered.body.status).toBe('DELIVERED')
  dbOrder = await Order.findById(order.id)
  expect(String(dbOrder.riderId)).toBe(nearRider.id)
  const nearAfter = await Rider.findById(nearRider.id)
  expect(nearAfter.activeOrders).toBe(0)
  expect(nearAfter.totalDeliveries).toBe(1)

  // No cancellation after delivery, even by an admin.
  const afterDelivery = await request.post(`/api/orders/${order.id}/cancel`).set(auth(customerToken)).send({ reason: 'Too late' })
  expect(afterDelivery.status).toBe(409)
  expect(['ILLEGAL_TRANSITION', 'CANCELLATION_NOT_ALLOWED']).toContain(afterDelivery.body.error.code)
  expect((await Order.findById(order.id)).status).toBe('DELIVERED')

  const finalTrack = await request.get(`/api/orders/${order.id}/track`).set(auth(customerToken))
  expect(finalTrack.body.status).toBe('DELIVERED')
  expect(finalTrack.body.etaMinutes).toBe(0)
  expect(finalTrack.body.progressPercent).toBe(100)
  expect(dbOrder.timeline.map((entry) => entry.status)).toEqual(
    expect.arrayContaining(['PLACED', 'ACCEPTED', 'READY', 'RIDER_ASSIGNED', 'PICKED_UP', 'DELIVERED']),
  )
})

test('expired offers cannot be accepted and dispatch moves to the next eligible rider', async () => {
  const { request } = ctx
  env.OFFER_EXPIRY_SECONDS = 1
  const setup = await makeSetup({ riders: 2, capacity: 1, customers: 1 })
  const { restaurant } = setup
  const [firstRider, secondRider] = setup.actors.riders
  await pingRider(setup, 0, restaurant.location.lat + 0.0008, restaurant.location.lng)
  await pingRider(setup, 1, restaurant.location.lat + 0.003, restaurant.location.lng)
  await startWorker()

  const order = await placeReadyOrder(setup)

  const firstOffer = await waitFor(
    () => RiderOffer.findOne({ orderId: order.id, status: 'pending' }).lean(),
    { label: 'first offer before expiry' },
  )
  expect(String(firstOffer.riderId)).toBe(firstRider.id)

  // Let the 1 second timeout fire and the worker try the next rider.
  const expired = await waitFor(
    () => RiderOffer.findOne({ _id: firstOffer._id, status: 'expired' }).lean(),
    { timeout: 7000, label: 'first offer expiry' },
  )
  expect(expired.expiryReason).toBe('timeout')

  const secondOffer = await waitFor(
    () =>
      RiderOffer.findOne({
        orderId: order.id,
        riderId: secondRider.id,
        status: 'pending',
        expiresAt: { $gt: new Date() },
      }).lean(),
    { timeout: 7000, label: 'second offer to next rider' },
  )
  expect(secondOffer._id.toString()).not.toBe(firstOffer._id.toString())

  // The expired offer stays in the API as unusable and is not listed as available.
  const lateAccept = await acceptOffer(setup, 0, String(firstOffer._id))
  expect(lateAccept.status).toBe(409)
  expect(['OFFER_EXPIRED', 'OFFER_NOT_ACTIVE']).toContain(lateAccept.body.error.code)
  expect(await getOffers(setup, 0)).toHaveLength(0)
  const stillUnassigned = await Order.findById(order.id)
  expect(stillUnassigned.riderId).toBeNull()
  expect((await Rider.findById(firstRider.id)).activeOrders).toBe(0)

  const accepted = await acceptOffer(setup, 1, String(secondOffer._id))
  expect(accepted.status).toBe(200)
  expect(accepted.body.order.riderId).toBe(secondRider.id)
  expect((await Rider.findById(secondRider.id)).activeOrders).toBe(1)
  expect((await Rider.findById(firstRider.id)).activeOrders).toBe(0)

  const offers = await RiderOffer.find({ orderId: order.id }).sort({ createdAt: 1 }).lean()
  expect(offers.map((o) => o.status)).toEqual(['expired', 'accepted'])
  expect(offers.filter((o) => o.status === 'pending')).toHaveLength(0)
})

test('rider capacity is enforced atomically when one rider is offered two orders', async () => {
  const { request } = ctx
  await startWorker()
  const setup = await makeSetup({ riders: 1, capacity: 1, customers: 2 })
  const rider = setup.actors.riders[0]

  const [orderA, orderB] = await Promise.all([placeReadyOrder(setup, { customerIndex: 0 }), placeReadyOrder(setup, { customerIndex: 1 })])

  const offers = await waitFor(
    async () => {
      const list = await RiderOffer.find({ riderId: rider.id, status: 'pending' }).lean()
      return list.length === 2 ? list : null
    },
    { label: 'two pending offers for one rider' },
  )
  expect(new Set(offers.map((o) => String(o.orderId))).size).toBe(2)
  expect(await getOffers(setup, 0)).toHaveLength(2)

  // Accept both at the same instant. Only one can reserve capacity.
  const [resA, resB] = await Promise.all([
    acceptOffer(setup, 0, String(offers[0]._id)),
    acceptOffer(setup, 0, String(offers[1]._id)),
  ])
  const statuses = [resA.status, resB.status].sort()
  expect(statuses[0]).toBe(200)
  expect([200, 409]).toContain(statuses[1])
  if (resA.status === 409) expect(resA.body.error.code).toBe('RIDER_AT_CAPACITY')
  if (resB.status === 409) expect(resB.body.error.code).toBe('RIDER_AT_CAPACITY')

  const dbRider = await Rider.findById(rider.id)
  expect(dbRider.activeOrders).toBe(1)
  expect(dbRider.capacity).toBe(1)
  const dbOrders = await Order.find({ _id: { $in: [orderA.id, orderB.id] } }).lean()
  expect(dbOrders.filter((o) => String(o.riderId) === rider.id)).toHaveLength(1)
  expect(dbOrders.filter((o) => !o.riderId)).toHaveLength(1)
  expect(await RiderOffer.countDocuments({ riderId: rider.id, status: 'accepted' })).toBe(1)

  // The failed pending offer is still not acceptable while the rider is full.
  const pending = await RiderOffer.findOne({ riderId: rider.id, orderId: { $in: [orderA.id, orderB.id] }, status: 'pending' }).lean()
  if (pending) {
    const retry = await acceptOffer(setup, 0, String(pending._id))
    expect(retry.status).toBe(409)
    expect(retry.body.error.code).toBe('RIDER_AT_CAPACITY')
    expect((await Rider.findById(rider.id)).activeOrders).toBe(1)
  }
})

test('concurrent accepts of the same offer cannot double-assign or double-count capacity', async () => {
  await startWorker()
  const setup = await makeSetup({ riders: 1, capacity: 3, customers: 1 })
  const rider = setup.actors.riders[0]
  const order = await placeReadyOrder(setup)

  const offer = await waitFor(
    () => RiderOffer.findOne({ orderId: order.id, status: 'pending' }).lean(),
    { label: 'offer for concurrent accept' },
  )

  const responses = await Promise.all(
    Array.from({ length: 6 }, () => acceptOffer(setup, 0, String(offer._id))),
  )
  const successes = responses.filter((r) => r.status === 200)
  expect(successes.length).toBeGreaterThanOrEqual(1)
  expect(successes.filter((r) => r.body.alreadyAccepted === false)).toHaveLength(1)
  for (const response of responses) {
    if (response.status !== 200) {
      expect(response.status).toBe(409)
      expect(['ORDER_ALREADY_ASSIGNED', 'RIDER_AT_CAPACITY', 'OFFER_NOT_ACTIVE']).toContain(response.body.error.code)
    }
  }

  const dbOrder = await Order.findById(order.id)
  expect(String(dbOrder.riderId)).toBe(rider.id)
  expect(dbOrder.dispatchStatus).toBe('assigned')
  expect((await Rider.findById(rider.id)).activeOrders).toBe(1)
  expect(await RiderOffer.countDocuments({ orderId: order.id, status: 'accepted' })).toBe(1)
  expect(await RiderOffer.countDocuments({ orderId: order.id, status: 'pending' })).toBe(0)
})

test('duplicate dispatch jobs create at most one open offer, and no-rider retries follow the policy', async () => {
  const { request } = ctx
  await startWorker()
  const setup = await makeSetup({ riders: 1, capacity: 1, customers: 1 })
  const { restaurant } = setup
  const rider = setup.actors.riders[0]
  await pingRider(setup, 0, restaurant.location.lat + 0.002, restaurant.location.lng)
  const order = await createPaidOrder(setup)

  const { enqueueDispatch } = await import('../queues/dispatchQueue.js')
  const ready = await markReady(request, setup.restaurantToken, order.id)
  expect(ready.status).toBe(200)
  // Fire several duplicate jobs at the same time as the READY job.
  await Promise.all(Array.from({ length: 5 }, () => enqueueDispatch(order.id, { delay: 0, reason: 'duplicate_test' })))

  const offer = await waitFor(
    () => RiderOffer.findOne({ orderId: order.id, status: 'pending' }).lean(),
    { label: 'single pending offer under duplicate jobs' },
  )
  expect(String(offer.riderId)).toBe(rider.id)
  await new Promise((resolve) => setTimeout(resolve, 500))
  expect(await RiderOffer.countDocuments({ orderId: order.id })).toBe(1)
  expect(await RiderOffer.countDocuments({ orderId: order.id, status: 'pending' })).toBe(1)

  // Reject the offer: same rider must not be offered the order again.
  const rejected = await request
    .post(`/api/riders/${rider.id}/offers/${offer._id}/reject`)
    .set(auth(rider.token))
    .send({})
  expect(rejected.status).toBe(200)

  const exhausted = await waitFor(
    async () => {
      const fresh = await Order.findById(order.id)
      return fresh.dispatchStatus === 'exhausted' ? fresh : null
    },
    { timeout: 7000, label: 'dispatch exhaustion after retries' },
  )
  expect(exhausted.riderId).toBeNull()
  expect(exhausted.dispatchAttempts).toBe(env.DISPATCH_MAX_ATTEMPTS)
  expect(await RiderOffer.countDocuments({ orderId: order.id, riderId: rider.id })).toBe(1)
  expect((await Rider.findById(rider.id)).activeOrders).toBe(0)
})
