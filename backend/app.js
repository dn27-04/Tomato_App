import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import cookieParser from 'cookie-parser'
import mongoose from 'mongoose'
import swaggerUi from 'swagger-ui-express'
import { env, allowedOrigins } from './config/env.js'
import { getRedisClient } from './config/redis.js'
import { openapiSpec } from './docs/openapi.js'
import authRoutes from './routes/authRoutes.js'
import orderRoutes from './routes/orderRoutes.js'
import riderRoutes from './routes/riderRoutes.js'
import restaurantRoutes from './routes/restaurantRoutes.js'
import adminRoutes from './routes/adminRoutes.js'
import paymentRoutes from './routes/paymentRoutes.js'
import supportRoutes from './routes/supportRoutes.js'
import evalRoutes from './routes/evalRoutes.js'
import publicRoutes from './routes/publicRoutes.js'
import { errorHandler, notFoundHandler } from './middleware/errorMiddleware.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  )

  const origins = allowedOrigins()
  app.use(
    cors({
      origin(origin, callback) {
        // No Origin header: curl, server-to-server, webhook provider.
        if (!origin) return callback(null, true)
        if (origins.includes(origin)) return callback(null, true)
        return callback(null, false)
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Signature'],
    }),
  )

  if (env.NODE_ENV !== 'test') {
    app.use(morgan(env.isProduction ? 'combined' : 'dev'))
  }

  // Capture the exact raw JSON bytes for webhook HMAC verification.
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buffer) => {
        req.rawBody = Buffer.from(buffer)
      },
    }),
  )
  app.use(cookieParser())

  app.get('/', (_req, res) => {
    res.json({
      success: true,
      name: 'Tomato API',
      version: '1.0.0',
      documentation: '/docs',
      health: '/api/health',
    })
  })

  app.get('/api/health', async (_req, res) => {
    const database = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
    let redis = 'unavailable'
    try {
      if (mongoose.connection.readyState === 1) {
        const client = await Promise.race([
          getRedisClient(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500)),
        ])
        redis = (await client.ping()) === 'PONG' ? 'connected' : 'unavailable'
      }
    } catch {
      redis = 'unavailable'
    }
    const healthy = database === 'connected' && redis === 'connected'
    res.status(healthy ? 200 : 503).json({
      success: healthy,
      status: healthy ? 'ok' : 'degraded',
      service: 'tomato-api',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      services: { database, redis },
    })
  })

  app.use('/openapi.json', (_req, res) => res.json(openapiSpec))
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapiSpec, { customSiteTitle: 'Tomato API Documentation' }))

  app.use('/api/auth', authRoutes)
  app.use('/api/orders', orderRoutes)
  app.use('/api/riders', riderRoutes)
  app.use('/api/restaurants', restaurantRoutes)
  app.use('/api/admin', adminRoutes)
  app.use('/api/payments', paymentRoutes)
  app.use('/api/support', supportRoutes)
  app.use('/api/eval', evalRoutes)
  app.use('/api/public', publicRoutes)

  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}
