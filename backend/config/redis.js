import IORedis from 'ioredis'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { env } from './env.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')

let redisUrlPromise = null
let sharedClient = null
let localProcess = null

function findRedisBinary() {
  const candidates = [
    process.env.REDIS_SERVER_PATH,
    path.join(root, '.local/bin/redis-server'),
    '/usr/local/bin/redis-server',
    '/usr/bin/redis-server',
  ].filter(Boolean)
  return candidates.find((candidate) => fs.existsSync(candidate)) || null
}

function waitForPort(port, timeoutMs = 12000) {
  const started = Date.now()
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect({ host: '127.0.0.1', port })
      socket.once('connect', () => {
        socket.end()
        resolve(true)
      })
      socket.once('error', () => {
        socket.destroy()
        if (Date.now() - started > timeoutMs) reject(new Error('Redis did not start in time'))
        else setTimeout(attempt, 200)
      })
    }
    attempt()
  })
}

async function localRedisReachable(url) {
  const client = new IORedis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
    connectTimeout: 1200,
  })
  client.on('error', () => {})
  try {
    await client.connect()
    await client.ping()
    await client.quit()
    return true
  } catch {
    client.disconnect()
    return false
  }
}

async function ensureLocalRedis() {
  const port = 6379
  const url = `redis://127.0.0.1:${port}`
  if (await localRedisReachable(url)) return url

  const binary = findRedisBinary()
  if (!binary) {
    throw new Error(
      'Redis is not running and no redis-server binary was found. Install Redis or set REDIS_URL.',
    )
  }
  const dataDir = path.join(root, '.data/redis')
  fs.mkdirSync(dataDir, { recursive: true })
  localProcess = spawn(
    binary,
    [
      '--port', String(port),
      '--bind', '127.0.0.1',
      '--dir', dataDir,
      '--appendonly', 'yes',
      '--appendfilename', 'tomato.aof',
      '--save', '',
      '--protected-mode', 'no',
    ],
    { stdio: 'ignore', detached: true },
  )
  localProcess.unref()
  await waitForPort(port)
  console.log('[redis] Local Redis started on 127.0.0.1:6379 (data: .data/redis)')
  return url
}

/** Resolve REDIS_URL. With no REDIS_URL, start a persistent local Redis in dev. */
export async function getRedisUrl() {
  if (env.REDIS_URL) return env.REDIS_URL
  if (env.isProduction) throw new Error('REDIS_URL is required in production')
  if (!redisUrlPromise) redisUrlPromise = ensureLocalRedis()
  return redisUrlPromise
}

export function redisOptions() {
  return {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    retryStrategy: (times) => Math.min(times * 200, 3000),
  }
}

/** BullMQ-compatible shared connection. */
export async function getRedisClient() {
  if (sharedClient && sharedClient.status !== 'end') return sharedClient
  const url = await getRedisUrl()
  sharedClient = new IORedis(url, redisOptions())
  sharedClient.on('error', (error) => {
    console.error('[redis] connection error:', error.message)
  })
  return sharedClient
}

export async function closeRedis() {
  if (sharedClient) {
    try {
      await sharedClient.quit()
    } catch {
      sharedClient.disconnect()
    }
    sharedClient = null
  }
  redisUrlPromise = null
}
