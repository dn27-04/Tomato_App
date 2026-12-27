import dotenv from 'dotenv'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(here, '../.env') })

const num = (value, fallback) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) && value !== undefined && value !== '' ? parsed : fallback
}

const nodeEnv = process.env.NODE_ENV || 'development'
const isProduction = nodeEnv === 'production'

export const env = {
  NODE_ENV: nodeEnv,
  isProduction,
  PORT: num(process.env.PORT, 5000),
  MONGO_URI: process.env.MONGO_URI || '',
  REDIS_URL: process.env.REDIS_URL || '',
  JWT_SECRET:
    process.env.JWT_SECRET ||
    (isProduction ? '' : 'tomato-local-development-secret-change-before-production-2026'),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '1d',
  COOKIE_NAME: process.env.COOKIE_NAME || 'tomato_token',
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:3000',
  ADMIN_NAME: process.env.ADMIN_NAME || 'Tomato Administrator',
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || 'admin@tomato.com',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || '',
  WEBHOOK_SECRET: process.env.WEBHOOK_SECRET || 'whsec_aiopen_r2_test',
  WEBHOOK_TOLERANCE_SECONDS: num(process.env.WEBHOOK_TOLERANCE_SECONDS, 300),
  ENABLE_EVAL_ACTORS:
    (process.env.ENABLE_EVAL_ACTORS ?? (isProduction ? 'false' : 'true')) === 'true',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  DISPATCH_RADIUS_KM: num(process.env.DISPATCH_RADIUS_KM, 8),
  DISPATCH_MAX_ATTEMPTS: num(process.env.DISPATCH_MAX_ATTEMPTS, 5),
  DISPATCH_RETRY_BASE_MS: num(process.env.DISPATCH_RETRY_BASE_MS, 2000),
  DISPATCH_RETRY_MAX_MS: num(process.env.DISPATCH_RETRY_MAX_MS, 30000),
  OFFER_EXPIRY_SECONDS: num(process.env.OFFER_EXPIRY_SECONDS, 30),
  DISPATCH_WORKER_CONCURRENCY: num(process.env.DISPATCH_WORKER_CONCURRENCY, 20),
  RIDER_CAPACITY_DEFAULT: num(process.env.RIDER_CAPACITY_DEFAULT, 3),
  RIDER_SILENCE_SECONDS: num(process.env.RIDER_SILENCE_SECONDS, 60),
  OFFLINE_SWEEP_INTERVAL_MS: num(process.env.OFFLINE_SWEEP_INTERVAL_MS, 15000),
  AVERAGE_RIDER_SPEED_KMH: num(process.env.AVERAGE_RIDER_SPEED_KMH, 22),
  RESTAURANT_PREP_MINUTES: num(process.env.RESTAURANT_PREP_MINUTES, 12),
  DEFAULT_TAX_RATE: num(process.env.DEFAULT_TAX_RATE, 0.05),
  CURRENCY: process.env.CURRENCY || 'INR',
}

export function assertProductionConfig() {
  if (!env.isProduction) return
  const missing = []
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) missing.push('JWT_SECRET (min 32 chars)')
  if (!env.MONGO_URI) missing.push('MONGO_URI')
  if (!env.REDIS_URL) missing.push('REDIS_URL')
  if (!env.ADMIN_PASSWORD) missing.push('ADMIN_PASSWORD')
  if (missing.length) {
    throw new Error(`Missing production configuration: ${missing.join(', ')}`)
  }
}

export const allowedOrigins = () => {
  const raw = env.FRONTEND_URL.split(',').map((v) => v.trim()).filter(Boolean)
  if (!env.isProduction) {
    for (const origin of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:5173']) {
      if (!raw.includes(origin)) raw.push(origin)
    }
  }
  return raw
}
