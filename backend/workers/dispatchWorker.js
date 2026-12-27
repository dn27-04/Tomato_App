#!/usr/bin/env node
/**
 * Dispatch worker. Runs as an independent process (`npm run worker`) and can
 * also be embedded by tests or the load simulator.
 */
import { Worker } from 'bullmq'
import IORedis from 'ioredis'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { env } from '../config/env.js'
import { connectDB, disconnectDB } from '../config/db.js'
import { closeRedis, getRedisUrl, redisOptions } from '../config/redis.js'
import { closeDispatchQueue, DISPATCH_QUEUE, JOB_DISPATCH_ORDER, JOB_EXPIRE_OFFER } from '../queues/dispatchQueue.js'
import { dispatchOrder, expireOffer } from '../services/dispatchService.js'

export async function createDispatchWorker({ concurrency = env.DISPATCH_WORKER_CONCURRENCY } = {}) {
  const url = await getRedisUrl()
  const connection = new IORedis(url, redisOptions())
  connection.on('error', (error) => console.error('[worker] redis error:', error.message))

  const worker = new Worker(
    DISPATCH_QUEUE,
    async (job) => {
      if (job.name === JOB_DISPATCH_ORDER) {
        return dispatchOrder(job.data.orderId, { attempt: job.data.attempt || 0 })
      }
      if (job.name === JOB_EXPIRE_OFFER) {
        return expireOffer(job.data.offerId)
      }
      throw new Error(`Unknown dispatch job: ${job.name}`)
    },
    {
      connection,
      concurrency,
      lockDuration: 30000,
    },
  )

  worker.on('failed', (job, error) => {
    console.error(`[worker] job ${job?.id || '?'} (${job?.name || '?'}) failed:`, error.message)
  })
  worker.on('error', (error) => {
    console.error('[worker] error:', error.message)
  })
  // Keep a reference so callers can close the exact Redis connection.
  worker.redisConnection = connection
  return worker
}

export async function closeDispatchWorker(worker) {
  if (!worker) return
  try {
    await worker.close()
  } finally {
    if (worker.redisConnection) {
      try {
        await worker.redisConnection.quit()
      } catch {
        worker.redisConnection.disconnect()
      }
    }
  }
}

async function main() {
  await connectDB()
  const worker = await createDispatchWorker()
  console.log(
    `[worker] Dispatch worker ready (queue: ${DISPATCH_QUEUE}, concurrency: ${env.DISPATCH_WORKER_CONCURRENCY}, offer expiry: ${env.OFFER_EXPIRY_SECONDS}s)`,
  )

  let closing = false
  const shutdown = async (signal) => {
    if (closing) return
    closing = true
    console.log(`[worker] ${signal} received, closing...`)
    await closeDispatchWorker(worker)
    await closeDispatchQueue()
    await closeRedis()
    await disconnectDB()
    process.exit(0)
  }
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
  process.on('SIGINT', () => void shutdown('SIGINT'))
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  main().catch((error) => {
    console.error('[worker] failed to start:', error)
    process.exit(1)
  })
}
