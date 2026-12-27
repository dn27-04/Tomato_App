import http from 'node:http'
import { Server } from 'socket.io'
import { createApp } from './app.js'
import { env, allowedOrigins, assertProductionConfig } from './config/env.js'
import { connectDB, disconnectDB } from './config/db.js'
import { closeRedis, getRedisClient } from './config/redis.js'
import { setupTrackingSocket } from './sockets/trackingSocket.js'
import { closeRealtime, initRealtime, adminRoom, publishRealtime } from './utils/realtime.js'
import { closeDispatchQueue } from './queues/dispatchQueue.js'
import { reconcileDispatches } from './services/dispatchService.js'
import { sweepSilentRiders } from './services/locationService.js'

const app = createApp()
const server = http.createServer(app)
const io = new Server(server, {
  cors: { origin: allowedOrigins(), credentials: true },
  pingInterval: 25000,
  pingTimeout: 20000,
})
app.set('io', io)
setupTrackingSocket(io)

let sweepTimer = null
let reconcileTimer = null

async function runOfflineSweep() {
  try {
    const { modifiedCount } = await sweepSilentRiders()
    if (modifiedCount > 0 && env.NODE_ENV !== 'test') {
      console.log(`[dispatcher] ${modifiedCount} silent rider(s) marked offline`)
      await publishRealtime(adminRoom(), 'dispatch:update', {
        type: 'riders_marked_offline',
        count: modifiedCount,
        at: new Date().toISOString(),
      })
    }
  } catch (error) {
    console.error('[dispatcher] offline sweep failed:', error.message)
  }
}

async function runReconcile() {
  try {
    const result = await reconcileDispatches()
    if ((result.dispatchesQueued || result.expiryScheduled) && env.NODE_ENV !== 'test') {
      console.log(`[dispatcher] reconciled dispatches=${result.dispatchesQueued}, expiryJobs=${result.expiryScheduled}`)
    }
  } catch (error) {
    console.error('[dispatcher] reconcile failed:', error.message)
  }
}

async function start() {
  assertProductionConfig()
  await connectDB()
  await getRedisClient()
  await initRealtime(io)

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(env.PORT, '0.0.0.0', resolve)
  })
  console.log(`[api] Tomato API listening on http://localhost:${env.PORT}`)
  console.log(`[api] Swagger docs: http://localhost:${env.PORT}/docs`)
  console.log(`[api] Evaluation actors: ${env.ENABLE_EVAL_ACTORS ? 'enabled' : 'disabled'}`)

  // Riders silent for 60s are marked offline; recovery reconciliation re-queues
  // READY orders and recreates expiry jobs if Redis/worker was interrupted.
  setTimeout(runOfflineSweep, 1500)
  setTimeout(runReconcile, 3000)
  sweepTimer = setInterval(runOfflineSweep, env.OFFLINE_SWEEP_INTERVAL_MS)
  reconcileTimer = setInterval(runReconcile, 15000)
  sweepTimer.unref?.()
  reconcileTimer.unref?.()
}

let closing = false
async function shutdown(signal) {
  if (closing) return
  closing = true
  console.log(`[api] ${signal} received, shutting down...`)
  clearInterval(sweepTimer)
  clearInterval(reconcileTimer)
  io.close()
  await new Promise((resolve) => server.close(resolve))
  await closeDispatchQueue()
  await closeRealtime()
  await closeRedis()
  await disconnectDB()
  process.exit(0)
}
process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))

start().catch((error) => {
  console.error('[api] failed to start:', error)
  process.exit(1)
})
