import { Queue } from 'bullmq'
import { getRedisClient } from '../config/redis.js'

export const DISPATCH_QUEUE = 'tomato-dispatch'
export const JOB_DISPATCH_ORDER = 'dispatch-order'
export const JOB_EXPIRE_OFFER = 'expire-offer'

let queue = null

export async function getDispatchQueue() {
  if (queue) return queue
  const connection = await getRedisClient()
  queue = new Queue(DISPATCH_QUEUE, {
    connection,
    defaultJobOptions: {
      removeOnComplete: { age: 3600, count: 2000 },
      removeOnFail: { age: 86400, count: 5000 },
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
    },
  })
  queue.on('error', (error) => console.error('[queue] error:', error.message))
  return queue
}

/** Enqueue a dispatch attempt. Dispatch NEVER runs inside an HTTP request. */
export async function enqueueDispatch(orderId, { delay = 0, attempt = 0, reason = 'ready' } = {}) {
  const q = await getDispatchQueue()
  return q.add(
    JOB_DISPATCH_ORDER,
    { orderId: String(orderId), attempt, reason },
    {
      delay,
      // Unique per enqueue. Idempotency is enforced in MongoDB, not by the job id.
      jobId: `dispatch-${orderId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    },
  )
}

/** Schedule the 30 second offer timeout in the queue. */
export async function enqueueOfferExpiry(offerId, orderId, delayMs) {
  const q = await getDispatchQueue()
  return q.add(
    JOB_EXPIRE_OFFER,
    { offerId: String(offerId), orderId: String(orderId) },
    { delay: Math.max(0, delayMs), jobId: `expire-offer-${offerId}` },
  )
}

export async function closeDispatchQueue() {
  if (queue) {
    const q = queue
    queue = null
    await q.close()
  }
}
