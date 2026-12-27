#!/usr/bin/env node
/**
 * Tomato concurrency load simulation.
 *
 * Defaults: 100 online riders, 300 customer orders arriving over 120 seconds,
 * 10 kitchens, 30 customers, rider capacity 3. The script starts its own
 * disposable MongoDB (mongodb-memory-server), Redis (local redis-server binary),
 * HTTP server for the real Express app and an in-process BullMQ dispatch worker.
 * It drives the public API exactly like real clients:
 *
 *   - riders ping their location every 5 seconds
 *   - each order is placed, paid through a signed webhook, then marked READY
 *   - the worker offers READY orders to the nearest eligible rider
 *   - riders poll offers, accept (some accept twice concurrently), pick up, deliver
 *
 * At the end it queries MongoDB directly and checks concurrency invariants:
 * no double assignment, no duplicate accepted offers, capacity never exceeded,
 * rider counters match the orders, and every delivered order was accepted once.
 *
 * Configure with env vars: LOAD_RIDERS, LOAD_ORDERS, LOAD_DURATION_SECONDS,
 * LOAD_RESTAURANTS, LOAD_CUSTOMERS, LOAD_RIDER_CAPACITY, LOAD_DRAIN_TIMEOUT_SECONDS.
 */
import http from 'node:http'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const backend = path.resolve(here, '..')
const root = path.resolve(backend, '..')

const number = (value, fallback) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

const CONFIG = {
  riders: Math.round(number(process.env.LOAD_RIDERS, 100)),
  orders: Math.round(number(process.env.LOAD_ORDERS, 300)),
  durationSeconds: number(process.env.LOAD_DURATION_SECONDS, 120),
  drainTimeoutSeconds: number(process.env.LOAD_DRAIN_TIMEOUT_SECONDS, 120),
  restaurants: Math.round(number(process.env.LOAD_RESTAURANTS, 10)),
  customers: Math.round(number(process.env.LOAD_CUSTOMERS, 30)),
  riderCapacity: Math.round(number(process.env.LOAD_RIDER_CAPACITY, 3)),
  duplicateAcceptEvery: Math.round(number(process.env.LOAD_DUPLICATE_ACCEPT_EVERY, 7)),
  center: { lat: 9.9252, lng: 78.1198 },
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const log = (...args) => console.log('[load]', ...args)
const runId = `${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`

function findRedisBinary() {
  const candidates = [
    process.env.REDIS_SERVER_PATH,
    path.join(root, '.local/bin/redis-server'),
    '/usr/local/bin/redis-server',
    '/usr/bin/redis-server',
  ].filter(Boolean)
  return candidates.find((candidate) => fs.existsSync(candidate)) || null
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

function waitForPort(port, timeoutMs = 10000) {
  const started = Date.now()
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect({ host: '127.0.0.1', port })
      socket.once('connect', () => {
        socket.end()
        resolve()
      })
      socket.once('error', () => {
        socket.destroy()
        if (Date.now() - started > timeoutMs) reject(new Error('Disposable Redis did not start'))
        else setTimeout(attempt, 100)
      })
    }
    attempt()
  })
}

const stats = {
  placed: 0,
  paid: 0,
  ready: 0,
  delivered: 0,
  acceptRequests: 0,
  acceptSuccess: 0,
  acceptIdempotentReplay: 0,
  acceptRejected: 0,
  acceptRejectCodes: {},
  duplicateAcceptPairs: 0,
  duplicatePairsBothAccepted: 0,
  duplicatePairsOneAccepted: 0,
  duplicatePairsNoneAccepted: 0,
  duplicatePairsBothNonIdempotentSuccess: 0,
  orderErrors: 0,
  paymentErrors: 0,
  readyErrors: 0,
  pickupErrors: 0,
  deliverErrors: 0,
  pingRequests: 0,
  pingErrors: 0,
  offerPolls: 0,
  offerPollErrors: 0,
  unexpectedStatuses: {},
  loopErrors: 0,
  monitorSamples: 0,
  monitorOverCapacitySamples: 0,
  monitorMaxActiveOrders: 0,
  errorSamples: [],
}

function recordError(kind, detail) {
  if (stats.errorSamples.length < 25) stats.errorSamples.push(`${kind}: ${String(detail).slice(0, 240)}`)
}

function bump(map, key) {
  map[key] = (map[key] || 0) + 1
}

async function main() {
  const redisBinary = findRedisBinary()
  if (!redisBinary) throw new Error('No redis-server binary found. Set REDIS_SERVER_PATH or install Redis.')

  const redisPort = await freePort()
  const redisProcess = spawn(
    redisBinary,
    ['--port', String(redisPort), '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no', '--protected-mode', 'no'],
    { stdio: 'ignore' },
  )

  let mongo = null
  let mongoose = null
  let httpServer = null
  let worker = null
  let closeDispatchWorker = null
  let closeDispatchQueue = null
  let closeRealtime = null
  let closeRedis = null
  const monitorTimer = null
  let exitCode = 0

  try {
    await waitForPort(redisPort)

    // Environment must be set before importing backend modules: config/env.js reads it at import time.
    process.env.NODE_ENV = 'test'
    process.env.REDIS_URL = `redis://127.0.0.1:${redisPort}/0`
    process.env.JWT_SECRET = 'tomato-load-simulation-jwt-secret-at-least-32-chars'
    process.env.WEBHOOK_SECRET = `whsec_load_${runId}`
    process.env.ENABLE_EVAL_ACTORS = 'true'
    process.env.GEMINI_API_KEY = ''
    process.env.DISPATCH_RETRY_BASE_MS = '150'
    process.env.DISPATCH_RETRY_MAX_MS = '600'
    process.env.DISPATCH_MAX_ATTEMPTS = '4'
    process.env.DISPATCH_WORKER_CONCURRENCY = '50'
    process.env.DISPATCH_RADIUS_KM = '8'
    process.env.OFFER_EXPIRY_SECONDS = '30'
    process.env.RIDER_SILENCE_SECONDS = '60'
    process.env.OFFLINE_SWEEP_INTERVAL_MS = '60000'

    const memoryModule = await import('mongodb-memory-server')
    mongoose = (await import('mongoose')).default
    const { createApp } = await import('../app.js')
    const { env } = await import('../config/env.js')
    const redis = await import('../config/redis.js')
    const queueModule = await import('../queues/dispatchQueue.js')
    const realtimeModule = await import('../utils/realtime.js')
    const workerModule = await import('../workers/dispatchWorker.js')
    const { signWebhook } = await import('../services/paymentService.js')
    const Order = (await import('../models/Order.js')).default
    const Rider = (await import('../models/Rider.js')).default
    const RiderOffer = (await import('../models/RiderOffer.js')).default

    closeRedis = redis.closeRedis
    closeDispatchQueue = queueModule.closeDispatchQueue
    closeRealtime = realtimeModule.closeRealtime
    closeDispatchWorker = workerModule.closeDispatchWorker

    mongo = await memoryModule.MongoMemoryServer.create()
    await mongoose.connect(mongo.getUri('tomato_load'))
    const app = createApp()
    await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()))
    await (await redis.getRedisClient()).flushdb()

    httpServer = http.createServer(app)
    await new Promise((resolve, reject) => {
      httpServer.once('error', reject)
      httpServer.listen(0, '127.0.0.1', resolve)
    })
    const baseUrl = `http://127.0.0.1:${httpServer.address().port}`

    worker = await workerModule.createDispatchWorker({ concurrency: env.DISPATCH_WORKER_CONCURRENCY })
    await worker.waitUntilReady()

    async function request(method, urlPath, { token, body, headers = {} } = {}) {
      const finalHeaders = { ...headers }
      if (token) finalHeaders.Authorization = `Bearer ${token}`
      let payload
      if (body !== undefined) {
        payload = typeof body === 'string' ? body : JSON.stringify(body)
        if (!finalHeaders['Content-Type']) finalHeaders['Content-Type'] = 'application/json'
      }
      const response = await fetch(`${baseUrl}${urlPath}`, { method, headers: finalHeaders, body: payload })
      const text = await response.text()
      let data = null
      try {
        data = text ? JSON.parse(text) : null
      } catch {
        data = text
      }
      return { status: response.status, data }
    }

    // ------------------------------------------------------------------
    // Seed actors through the public evaluation hook.
    // ------------------------------------------------------------------
    log(`Starting: riders=${CONFIG.riders}, orders=${CONFIG.orders} over ${CONFIG.durationSeconds}s, capacity=${CONFIG.riderCapacity}`)
    const actorsRes = await request('POST', '/api/eval/actors', {
      body: {
        riders: CONFIG.riders,
        restaurants: CONFIG.restaurants,
        customers: CONFIG.customers,
        near: CONFIG.center,
        rider_capacity: CONFIG.riderCapacity,
      },
    })
    if (actorsRes.status !== 201) throw new Error(`POST /api/eval/actors failed: ${actorsRes.status} ${JSON.stringify(actorsRes.data)}`)
    const { riders, restaurants, customers } = actorsRes.data

    const menus = {}
    await Promise.all(
      restaurants.map(async (restaurant) => {
        const res = await request('GET', `/api/restaurants/${restaurant.id}`)
        if (res.status !== 200) throw new Error(`GET restaurant ${restaurant.id} failed: ${res.status}`)
        menus[restaurant.id] = res.data.restaurant.menu
      }),
    )

    // ------------------------------------------------------------------
    // Riders: ping every 5s, poll offers, accept (some twice concurrently),
    // pick up and deliver.
    // ------------------------------------------------------------------
    const riderCtx = riders.map((rider, index) => ({
      ...rider,
      index,
      coords: {
        lat: CONFIG.center.lat + Math.sin(index * 1.7) * 0.007,
        lng: CONFIG.center.lng + Math.cos(index * 1.3) * 0.007,
      },
      pending: [],
      lastPing: 0,
      acceptedCount: 0,
    }))
    const state = { stop: false, producingDone: false }

    async function pingRider(rider) {
      stats.pingRequests += 1
      try {
        const res = await request('POST', `/api/riders/${rider.id}/location`, {
          token: rider.token,
          body: { latitude: rider.coords.lat, longitude: rider.coords.lng, timestamp: new Date().toISOString() },
        })
        if (res.status !== 200) {
          stats.pingErrors += 1
          recordError('ping', `${res.status} ${JSON.stringify(res.data)}`)
        }
      } catch (error) {
        stats.pingErrors += 1
        recordError('ping', error.message)
      }
      rider.lastPing = Date.now()
    }

    async function attemptAccept(rider, offer) {
      stats.acceptRequests += 1
      const path = `/api/riders/${rider.id}/offers/${offer.offer_id}/accept`
      try {
        const res = await request('POST', path, { token: rider.token, body: {} })
        if (res.status === 200) {
          const idempotent = Boolean(res.data?.alreadyAccepted)
          if (idempotent) stats.acceptIdempotentReplay += 1
          else stats.acceptSuccess += 1
          return {
            ok: true,
            idempotent,
            orderId: res.data?.order_id || res.data?.id || offer.order_id,
            code: null,
          }
        }
        if ([400, 403, 404, 409, 410, 422].includes(res.status)) {
          stats.acceptRejected += 1
          const code = res.data?.error?.code || String(res.status)
          bump(stats.acceptRejectCodes, code)
          return { ok: false, idempotent: false, orderId: offer.order_id, code }
        }
        bump(stats.unexpectedStatuses, `accept:${res.status}`)
        recordError('accept', `${res.status} ${JSON.stringify(res.data)}`)
        return { ok: false, idempotent: false, orderId: offer.order_id, code: `HTTP_${res.status}` }
      } catch (error) {
        stats.loopErrors += 1
        recordError('accept-exception', error.message)
        return { ok: false, idempotent: false, orderId: offer.order_id, code: 'EXCEPTION' }
      }
    }

    async function handleOffer(rider, offer) {
      const duplicate =
        CONFIG.duplicateAcceptEvery > 0 &&
        (rider.acceptedCount + 1) % CONFIG.duplicateAcceptEvery === 0
      if (!duplicate) {
        const result = await attemptAccept(rider, offer)
        if (result.ok) {
          rider.acceptedCount += 1
          rider.pending.push({ orderId: result.orderId })
        }
        return
      }
      stats.duplicateAcceptPairs += 1
      const [first, second] = await Promise.all([attemptAccept(rider, offer), attemptAccept(rider, offer)])
      const successes = [first, second].filter((entry) => entry.ok)
      const nonIdempotentSuccesses = successes.filter((entry) => !entry.idempotent).length
      if (successes.length === 2) stats.duplicatePairsBothAccepted += 1
      else if (successes.length === 1) stats.duplicatePairsOneAccepted += 1
      else stats.duplicatePairsNoneAccepted += 1
      if (nonIdempotentSuccesses > 1) stats.duplicatePairsBothNonIdempotentSuccess += 1
      if (successes.length > 0) {
        rider.acceptedCount += 1
        rider.pending.push({ orderId: successes[0].orderId || offer.order_id })
      }
    }

    async function riderLoop(rider) {
      try {
        await pingRider(rider)
        while (!state.stop || rider.pending.length > 0) {
          try {
            if (Date.now() - rider.lastPing >= 5000) await pingRider(rider)

            while (rider.pending.length > 0) {
              const job = rider.pending[0]
              const pickup = await request('POST', `/api/orders/${job.orderId}/status`, {
                token: rider.token,
                body: { status: 'PICKED_UP' },
              })
              if (pickup.status !== 200) {
                stats.pickupErrors += 1
                recordError('pickup', `${pickup.status} ${JSON.stringify(pickup.data)}`)
                rider.pending.shift()
                continue
              }
              await sleep(40)
              const deliver = await request('POST', `/api/orders/${job.orderId}/status`, {
                token: rider.token,
                body: { status: 'DELIVERED' },
              })
              if (deliver.status !== 200) {
                stats.deliverErrors += 1
                recordError('deliver', `${deliver.status} ${JSON.stringify(deliver.data)}`)
              } else {
                stats.delivered += 1
              }
              rider.pending.shift()
            }

            if (state.stop) break

            stats.offerPolls += 1
            const offersRes = await request('GET', `/api/riders/${rider.id}/offers`, { token: rider.token })
            if (offersRes.status === 200 && Array.isArray(offersRes.data?.offers)) {
              for (const offer of offersRes.data.offers) {
                if (state.stop) break
                await handleOffer(rider, offer)
              }
            } else {
              stats.offerPollErrors += 1
              recordError('offers', `${offersRes.status} ${JSON.stringify(offersRes.data)}`)
            }
          } catch (error) {
            stats.loopErrors += 1
            recordError('rider-loop', error.message)
          }
          if (!state.stop || rider.pending.length > 0) {
            await sleep(rider.pending.length > 0 ? 20 : 180 + (rider.index % 5) * 20)
          }
        }
      } catch (error) {
        stats.loopErrors += 1
        recordError('rider-loop-fatal', error.message)
      }
    }

    const riderLoops = riderCtx.map((rider) => riderLoop(rider))

    // Capacity monitor: samples the authoritative rider counters once per second.
    const monitor = setInterval(async () => {
      try {
        const rows = await Rider.aggregate([
          {
            $group: {
              _id: null,
              over: { $sum: { $cond: [{ $gt: ['$activeOrders', '$capacity'] }, 1, 0] } },
              maxActive: { $max: '$activeOrders' },
            },
          },
        ])
        stats.monitorSamples += 1
        const row = rows[0]
        if (row) {
          if (row.over > 0) stats.monitorOverCapacitySamples += 1
          if (row.maxActive > stats.monitorMaxActiveOrders) stats.monitorMaxActiveOrders = row.maxActive
        }
      } catch {
        // monitor sampling errors do not affect the simulation
      }
    }, 1000)

    // ------------------------------------------------------------------
    // Produce orders: place -> signed webhook payment -> READY.
    // ------------------------------------------------------------------
    const wallStart = Date.now()
    const intervalMs = CONFIG.orders > 1 ? (CONFIG.durationSeconds * 1000) / CONFIG.orders : 0
    for (let i = 0; i < CONFIG.orders; i += 1) {
      const targetAt = wallStart + i * intervalMs
      const wait = targetAt - Date.now()
      if (wait > 0) await sleep(wait)

      const restaurant = restaurants[i % restaurants.length]
      const menu = menus[restaurant.id]
      const item = menu[i % menu.length]
      const customer = customers[i % customers.length]
      const lat = CONFIG.center.lat + (((i * 37) % 100) / 100 - 0.5) * 0.03
      const lng = CONFIG.center.lng + (((i * 53) % 100) / 100 - 0.5) * 0.03

      try {
        const placed = await request('POST', '/api/orders', {
          token: customer.token,
          headers: { 'Idempotency-Key': `load_${runId}_${i}` },
          body: {
            restaurantId: restaurant.id,
            items: [{ menuItemId: item.id, quantity: 1 }],
            deliveryAddress: `Load test address ${i + 1}, Coimbatore`,
            deliveryLocation: { lat, lng },
          },
        })
        if (placed.status !== 201) {
          stats.orderErrors += 1
          recordError('place', `${placed.status} ${JSON.stringify(placed.data)}`)
          continue
        }
        const order = placed.data.order
        stats.placed += 1

        const raw = JSON.stringify({
          id: `evt_load_${runId}_${i}`,
          type: 'payment.succeeded',
          data: { orderId: order.id, amount: order.total, currency: order.currency || 'INR', paymentStatus: 'paid' },
        })
        const timestamp = Math.floor(Date.now() / 1000)
        const webhook = await request('POST', '/api/payments/webhook', {
          headers: { 'Content-Type': 'application/json', 'X-Signature': signWebhook(raw, timestamp, env.WEBHOOK_SECRET) },
          body: raw,
        })
        if (webhook.status !== 200) {
          stats.paymentErrors += 1
          recordError('webhook', `${webhook.status} ${JSON.stringify(webhook.data)}`)
          continue
        }
        stats.paid += 1

        const ready = await request('POST', `/api/orders/${order.id}/status`, {
          token: restaurant.token,
          body: { status: 'READY' },
        })
        if (ready.status !== 200) {
          stats.readyErrors += 1
          recordError('ready', `${ready.status} ${JSON.stringify(ready.data)}`)
          continue
        }
        stats.ready += 1
      } catch (error) {
        stats.orderErrors += 1
        recordError('produce-exception', error.message)
      }
    }
    state.producingDone = true
    const producedAt = Date.now()
    log(`All ${CONFIG.orders} order attempts finished in ${((producedAt - wallStart) / 1000).toFixed(1)}s. Draining deliveries...`)

    // ------------------------------------------------------------------
    // Drain until nothing is active, or nothing but exhausted orders remain.
    // ------------------------------------------------------------------
    const drainDeadline = Date.now() + CONFIG.drainTimeoutSeconds * 1000
    while (Date.now() < drainDeadline) {
      const [active, openOffers, exhaustedReady, preReadyStuck] = await Promise.all([
        Order.countDocuments({ status: { $in: ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP'] } }),
        RiderOffer.countDocuments({ status: 'pending', expiresAt: { $gt: new Date() } }),
        Order.countDocuments({ status: 'READY', riderId: null, dispatchStatus: 'exhausted' }),
        Order.countDocuments({ status: { $in: ['PLACED', 'ACCEPTED'] } }),
      ])
      if (active === 0) break
      if (openOffers === 0 && exhaustedReady > 0 && active === exhaustedReady + preReadyStuck) break
      await sleep(400)
    }

    state.stop = true
    await Promise.all(riderLoops)
    clearInterval(monitor)
    const finishedAt = Date.now()

    // ------------------------------------------------------------------
    // Final consistency checks directly against MongoDB.
    // ------------------------------------------------------------------
    const [allOrders, allRiders, allOffers] = await Promise.all([
      Order.find({}).select('status paymentStatus riderId dispatchStatus dispatchAttempts').lean(),
      Rider.find({}).select('capacity activeOrders totalDeliveries availability').lean(),
      RiderOffer.find({}).select('status orderId riderId').lean(),
    ])

    const orderStatus = {}
    for (const order of allOrders) bump(orderStatus, order.status)
    const offerStatus = {}
    for (const offer of allOffers) bump(offerStatus, offer.status)

    const acceptedByOrder = new Map()
    const acceptedRiderByOrder = new Map()
    const acceptedByRider = new Map()
    for (const offer of allOffers) {
      if (offer.status !== 'accepted') continue
      const orderKey = String(offer.orderId)
      acceptedByOrder.set(orderKey, (acceptedByOrder.get(orderKey) || 0) + 1)
      acceptedRiderByOrder.set(orderKey, String(offer.riderId))
      const riderKey = String(offer.riderId)
      acceptedByRider.set(riderKey, (acceptedByRider.get(riderKey) || 0) + 1)
    }

    const ordersById = new Map(allOrders.map((order) => [String(order._id), order]))
    const ordersWithMultipleAcceptedOffers = [...acceptedByOrder.entries()].filter(([, count]) => count > 1)
    const acceptedOfferRiderMismatch = []
    for (const [orderId, riderId] of acceptedRiderByOrder.entries()) {
      const order = ordersById.get(orderId)
      if (order && String(order.riderId || '') !== riderId) acceptedOfferRiderMismatch.push(orderId)
    }
    const deliveredOrders = allOrders.filter((order) => order.status === 'DELIVERED')
    const deliveredWithoutSingleAcceptedOffer = deliveredOrders.filter((order) => {
      const id = String(order._id)
      return acceptedByOrder.get(id) !== 1 || acceptedRiderByOrder.get(id) !== String(order.riderId)
    })
    const assignedWithoutAcceptedOffer = allOrders.filter((order) => {
      if (!order.riderId) return false
      const id = String(order._id)
      return acceptedRiderByOrder.get(id) !== String(order.riderId)
    })
    const ordersWithRiderButMultipleRidersImpossible = 0 // riderId is a single field; kept explicit for clarity

    const activeStatuses = new Set(['READY', 'PICKED_UP'])
    const expectedActive = new Map()
    const expectedDelivered = new Map()
    for (const order of allOrders) {
      if (!order.riderId) continue
      const riderKey = String(order.riderId)
      if (activeStatuses.has(order.status)) expectedActive.set(riderKey, (expectedActive.get(riderKey) || 0) + 1)
      if (order.status === 'DELIVERED') expectedDelivered.set(riderKey, (expectedDelivered.get(riderKey) || 0) + 1)
    }

    const ridersOverCapacity = allRiders.filter((rider) => rider.activeOrders > rider.capacity)
    const riderActiveCounterMismatch = []
    const riderDeliveredCounterMismatch = []
    let activeOrdersLeftover = 0
    for (const rider of allRiders) {
      const key = String(rider._id)
      const expectedActiveCount = expectedActive.get(key) || 0
      const expectedDeliveredCount = expectedDelivered.get(key) || 0
      activeOrdersLeftover += rider.activeOrders
      if (rider.activeOrders !== expectedActiveCount) {
        riderActiveCounterMismatch.push({ riderId: key, counter: rider.activeOrders, expected: expectedActiveCount })
      }
      if (rider.totalDeliveries !== expectedDeliveredCount) {
        riderDeliveredCounterMismatch.push({ riderId: key, counter: rider.totalDeliveries, expected: expectedDeliveredCount })
      }
    }

    const pendingUnexpiredOffers = allOffers.filter((offer) => offer.status === 'pending').length
    const exhaustedOrders = allOrders.filter((order) => order.status === 'READY' && !order.riderId && order.dispatchStatus === 'exhausted').length
    const nonDeliveredOrders = allOrders.length - deliveredOrders.length
    const unassignedOrders = allOrders.filter((order) => !order.riderId).length

    const totalAcceptedOffers = allOffers.filter((offer) => offer.status === 'accepted').length
    const totalRiderCapacity = allRiders.reduce((sum, rider) => sum + rider.capacity, 0)
    const activeAtFinish = allOrders.filter((order) => activeStatuses.has(order.status)).length

    const invariants = [
      ['no order has more than one accepted offer (one order, one rider)', ordersWithMultipleAcceptedOffers.length === 0, { violations: ordersWithMultipleAcceptedOffers.length }],
      ['each accepted offer matches the order rider', acceptedOfferRiderMismatch.length === 0, { violations: acceptedOfferRiderMismatch.length }],
      ['each delivered order has exactly one accepted offer from its rider', deliveredWithoutSingleAcceptedOffer.length === 0, { deliveredOrders: deliveredOrders.length, violations: deliveredWithoutSingleAcceptedOffer.length }],
      ['no assigned order lacks an accepted offer', assignedWithoutAcceptedOffer.length === 0, { violations: assignedWithoutAcceptedOffer.length }],
      ['rider activeOrders never exceeds capacity (final state)', ridersOverCapacity.length === 0, { violations: ridersOverCapacity.length, totalRiderCapacity }],
      ['capacity monitor never observed activeOrders > capacity', stats.monitorOverCapacitySamples === 0, { samples: stats.monitorSamples, overCapacitySamples: stats.monitorOverCapacitySamples, maxObservedActiveOrders: stats.monitorMaxActiveOrders }],
      ['rider activeOrders counters match active orders in MongoDB', riderActiveCounterMismatch.length === 0, { violations: riderActiveCounterMismatch.length, leftoverActiveOrders: activeOrdersLeftover }],
      ['rider totalDeliveries counters match delivered orders', riderDeliveredCounterMismatch.length === 0, { violations: riderDeliveredCounterMismatch.length }],
      ['concurrent duplicate accepts never processed twice', stats.duplicatePairsBothNonIdempotentSuccess === 0, { duplicatePairs: stats.duplicateAcceptPairs }],
      ['every produced order reached a final state before timeout', activeAtFinish === 0, { activeAtFinish, nonDeliveredOrders, exhaustedOrders }],
      ['every delivered order was accepted exactly once overall', totalAcceptedOffers === deliveredOrders.length, { acceptedOffers: totalAcceptedOffers, deliveredOrders: deliveredOrders.length }],
    ].map(([name, pass, detail]) => ({ name, pass, ...detail }))

    const failed = invariants.filter((entry) => !entry.pass)
    const elapsedSeconds = Number(((finishedAt - wallStart) / 1000).toFixed(1))
    const summary = {
      runId,
      generatedAt: new Date().toISOString(),
      environment: 'in-process HTTP server + real Express app + real MongoDB (mongodb-memory-server) + real Redis + BullMQ worker; no mocks',
      config: {
        riders: CONFIG.riders,
        orders: CONFIG.orders,
        arrivalWindowSeconds: CONFIG.durationSeconds,
        restaurants: CONFIG.restaurants,
        customers: CONFIG.customers,
        riderCapacity: CONFIG.riderCapacity,
        riderTotalCapacity: totalRiderCapacity,
        duplicateAcceptEvery: CONFIG.duplicateAcceptEvery,
        offerExpirySeconds: env.OFFER_EXPIRY_SECONDS,
        dispatchMaxAttempts: env.DISPATCH_MAX_ATTEMPTS,
        workerConcurrency: env.DISPATCH_WORKER_CONCURRENCY,
      },
      timing: {
        arrivalWindowSeconds: CONFIG.durationSeconds,
        drainSeconds: Number(((finishedAt - producedAt) / 1000).toFixed(2)),
        totalElapsedSeconds: elapsedSeconds,
        effectiveOrdersPerSecond: Number((allOrders.length / elapsedSeconds).toFixed(2)),
      },
      counts: {
        orders: {
          placed: stats.placed,
          paid: stats.paid,
          ready: stats.ready,
          delivered: deliveredOrders.length,
          byStatus: orderStatus,
          exhausted: exhaustedOrders,
          unassigned: unassignedOrders,
        },
        riders: {
          total: allRiders.length,
          totalCapacity: totalRiderCapacity,
          activeAtFinish: activeOrdersLeftover,
          maxActiveOrdersObserved: stats.monitorMaxActiveOrders,
          overCapacityAtFinish: ridersOverCapacity.length,
        },
        offers: {
          total: allOffers.length,
          byStatus: offerStatus,
          pendingUnexpired: pendingUnexpiredOffers,
          accepted: totalAcceptedOffers,
        },
      },
      acceptance: {
        acceptRequests: stats.acceptRequests,
        accepted: stats.acceptSuccess,
        idempotentReplays: stats.acceptIdempotentReplay,
        rejected: stats.acceptRejected,
        rejectCodes: stats.acceptRejectCodes,
        duplicatePairs: stats.duplicateAcceptPairs,
        duplicatePairsBothAccepted: stats.duplicatePairsBothAccepted,
        duplicatePairsOneAccepted: stats.duplicatePairsOneAccepted,
        duplicatePairsNoneAccepted: stats.duplicatePairsNoneAccepted,
      },
      activity: {
        riderPings: stats.pingRequests,
        pingErrors: stats.pingErrors,
        offerPolls: stats.offerPolls,
        offerPollErrors: stats.offerPollErrors,
        pickupErrors: stats.pickupErrors,
        deliverErrors: stats.deliverErrors,
        orderErrors: stats.orderErrors,
        paymentErrors: stats.paymentErrors,
        readyErrors: stats.readyErrors,
        loopErrors: stats.loopErrors,
      },
      invariants,
      passed: failed.length === 0,
      errorSamples: stats.errorSamples,
    }

    log('================ LOAD SIMULATION RESULT ================')
    console.log(JSON.stringify(summary, null, 2))
    log(`RESULT: ${summary.passed ? 'PASS' : 'FAIL'} — ${invariants.length - failed.length}/${invariants.length} invariants hold`)
    if (failed.length) {
      exitCode = 1
      for (const entry of failed) console.error(`[load] FAILED invariant: ${entry.name}`)
    }
  } finally {
    try {
      if (worker && closeDispatchWorker) await closeDispatchWorker(worker)
    } catch {
      // ignore cleanup errors
    }
    try {
      if (closeDispatchQueue) await closeDispatchQueue()
    } catch {
      // ignore
    }
    try {
      if (closeRealtime) await closeRealtime()
    } catch {
      // ignore
    }
    try {
      if (closeRedis) await closeRedis()
    } catch {
      // ignore
    }
    try {
      if (httpServer) {
        httpServer.closeAllConnections?.()
        await new Promise((resolve) => httpServer.close(resolve))
      }
    } catch {
      // ignore
    }
    try {
      if (mongoose && mongoose.connection.readyState !== 0) await mongoose.disconnect()
    } catch {
      // ignore
    }
    try {
      if (mongo) await mongo.stop()
    } catch {
      // ignore
    }
    try {
      redisProcess.kill('SIGTERM')
    } catch {
      // ignore
    }
  }

  process.exit(exitCode)
}

main().catch((error) => {
  console.error('[load] Simulation failed to run:', error)
  process.exit(1)
})
