#!/usr/bin/env node
/**
 * Local infrastructure helper used by `npm run dev` (scripts/dev.mjs).
 * Starts one persistent local MongoDB (mongodb-memory-server, .data/mongo)
 * and one local Redis when MONGO_URI / REDIS_URL are empty, then prints a
 * single ready line that the dev launcher reads:
 *
 *   __TOMATO_LOCAL_READY__{"mongoUri":"mongodb://...","redisUrl":"redis://..."}
 *
 * It stays alive so the API and the dispatch worker share the same instances
 * instead of racing to start their own.
 */
import { connectDB, disconnectDB, getMemoryServer } from '../config/db.js'
import { closeRedis, getRedisUrl } from '../config/redis.js'
import { env } from '../config/env.js'

const READY_PREFIX = '__TOMATO_LOCAL_READY__'
let shuttingDown = false

async function shutdown() {
  if (shuttingDown) return
  shuttingDown = true
  try {
    await closeRedis()
  } catch {
    // ignore
  }
  try {
    await disconnectDB()
  } catch {
    // ignore
  }
  process.exit(0)
}

process.on('SIGTERM', () => void shutdown())
process.on('SIGINT', () => void shutdown())

async function main() {
  let mongoUri = env.MONGO_URI
  if (!mongoUri) {
    await connectDB()
    const memoryServer = getMemoryServer()
    if (!memoryServer) throw new Error('Local MongoDB did not start')
    mongoUri = memoryServer.getUri('tomato')
  }
  const redisUrl = await getRedisUrl()
  process.stdout.write(`${READY_PREFIX}${JSON.stringify({ mongoUri, redisUrl })}\n`)
  // Keep the process (and therefore MongoDB) alive until the launcher stops it.
  setInterval(() => {}, 1 << 30)
}

main().catch(async (error) => {
  console.error('[local] failed to start local services:', error.message)
  try {
    await disconnectDB()
  } catch {
    // ignore
  }
  process.exit(1)
})
