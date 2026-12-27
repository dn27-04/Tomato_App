import IORedis from 'ioredis'
import { getRedisClient, getRedisUrl, redisOptions } from '../config/redis.js'

const CHANNEL = 'tomato:realtime'
let ioServer = null
let subscriber = null

/**
 * Bridge Socket.IO and BullMQ worker processes through Redis pub/sub.
 * The API process owns the Socket.IO server; any process can publish events.
 */
export async function initRealtime(io) {
  ioServer = io
  if (subscriber) return
  const url = await getRedisUrl()
  subscriber = new IORedis(url, redisOptions())
  subscriber.on('error', (error) => console.error('[realtime] subscriber error:', error.message))
  await subscriber.subscribe(CHANNEL)
  subscriber.on('message', (_channel, message) => {
    try {
      const { room, event, payload } = JSON.parse(message)
      if (!ioServer) return
      if (room) ioServer.to(room).emit(event, payload)
      else ioServer.emit(event, payload)
    } catch (error) {
      console.error('[realtime] could not deliver event:', error.message)
    }
  })
}

export async function publishRealtime(room, event, payload) {
  try {
    const client = await getRedisClient()
    await client.publish(CHANNEL, JSON.stringify({ room: room || null, event, payload }))
  } catch (error) {
    // Realtime notifications are best-effort; DB state remains authoritative.
    console.error(`[realtime] publish failed (${event}):`, error.message)
  }
}

export function orderRoom(orderId) {
  return `order:${orderId}`
}
export function riderRoom(riderId) {
  return `rider:${riderId}`
}
export function restaurantRoom(restaurantId) {
  return `restaurant:${restaurantId}`
}
export function adminRoom() {
  return 'admin:dispatch'
}

export async function closeRealtime() {
  ioServer = null
  if (subscriber) {
    try {
      await subscriber.quit()
    } catch {
      subscriber.disconnect()
    }
    subscriber = null
  }
}
