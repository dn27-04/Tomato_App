#!/usr/bin/env node
/**
 * Starts a disposable local redis-server, then runs Jest with real Redis and
 * mongodb-memory-server. Keeps integration tests independent of system services.
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const backend = path.resolve(here, '..')
const root = path.resolve(backend, '..')

function findRedisBinary() {
  const candidates = [
    process.env.REDIS_SERVER_PATH,
    path.join(root, '.local/bin/redis-server'),
    '/usr/local/bin/redis-server',
    '/usr/bin/redis-server',
  ].filter(Boolean)
  return candidates.find((candidate) => fs.existsSync(candidate))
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

async function main() {
  if (!process.env.REDIS_URL) {
    const binary = findRedisBinary()
    if (!binary) {
      console.error('No redis-server binary found. Install Redis or set REDIS_URL.')
      process.exit(1)
    }
    const port = await freePort()
    const redis = spawn(
      binary,
      ['--port', String(port), '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no', '--protected-mode', 'no'],
      { stdio: 'ignore' },
    )
    try {
      await waitForPort(port)
      process.env.REDIS_URL = `redis://127.0.0.1:${port}/0`
      const result = spawnSync(
        process.execPath,
        ['--experimental-vm-modules', path.join(backend, 'node_modules/jest/bin/jest.js'), '--runInBand', '--forceExit', ...process.argv.slice(2)],
        {
          cwd: backend,
          stdio: 'inherit',
          env: {
            ...process.env,
            NODE_ENV: 'test',
            NODE_OPTIONS: '--experimental-vm-modules',
            REDIS_URL: process.env.REDIS_URL,
            JWT_SECRET: 'tomato-test-jwt-secret-at-least-32-characters-long',
            WEBHOOK_SECRET: 'whsec_aiopen_r2_test',
            ENABLE_EVAL_ACTORS: 'true',
            GEMINI_API_KEY: '',
            DISPATCH_RETRY_BASE_MS: '80',
            DISPATCH_RETRY_MAX_MS: '300',
            DISPATCH_MAX_ATTEMPTS: '3',
            OFFLINE_SWEEP_INTERVAL_MS: '60000',
          },
        },
      )
      process.exitCode = result.status ?? 1
    } finally {
      redis.kill('SIGTERM')
    }
    return
  }

  const result = spawnSync(
    process.execPath,
    ['--experimental-vm-modules', path.join(backend, 'node_modules/jest/bin/jest.js'), '--runInBand', '--forceExit', ...process.argv.slice(2)],
    { cwd: backend, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'test', NODE_OPTIONS: '--experimental-vm-modules' } },
  )
  process.exitCode = result.status ?? 1
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
