import { env } from '../config/env.js'
import { resolveUserFromToken } from '../middleware/authMiddleware.js'
import Order from '../models/Order.js'
import Restaurant from '../models/Restaurant.js'
import Rider from '../models/Rider.js'
import { buildTrackingSnapshot } from '../services/etaService.js'
import { adminRoom, orderRoom, restaurantRoom, riderRoom } from '../utils/realtime.js'

function tokenFromHandshake(socket) {
  const authToken = socket.handshake.auth?.token
  if (authToken) return authToken
  const header = socket.handshake.headers?.authorization || ''
  if (header.startsWith('Bearer ')) return header.slice(7).trim()
  const cookieHeader = socket.handshake.headers?.cookie || ''
  const prefix = `${env.COOKIE_NAME}=`
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) return decodeURIComponent(trimmed.slice(prefix.length))
  }
  return null
}

/** Order ownership/role check shared by REST tracking and Socket.IO subscriptions. */
export async function canTrackOrder(user, order) {
  if (!user || !order) return false
  if (user.role === 'admin') return true
  if (user.role === 'customer') return String(order.customerId) === String(user._id)
  if (user.role === 'restaurant') {
    const restaurant = await Restaurant.findOne({ ownerId: user._id }).select('_id')
    return Boolean(restaurant && String(restaurant._id) === String(order.restaurantId))
  }
  if (user.role === 'rider') {
    const rider = await Rider.findOne({ userId: user._id }).select('_id')
    return Boolean(rider && order.riderId && String(order.riderId) === String(rider._id))
  }
  return false
}

export function setupTrackingSocket(io) {
  io.use(async (socket, next) => {
    try {
      const token = tokenFromHandshake(socket)
      socket.user = await resolveUserFromToken(token)
      next()
    } catch (error) {
      next(new Error(error.code || 'UNAUTHORIZED'))
    }
  })

  io.on('connection', async (socket) => {
    const user = socket.user

    // Automatically join role-wide rooms for server-pushed notifications.
    if (user.role === 'restaurant') {
      const restaurant = await Restaurant.findOne({ ownerId: user._id }).select('_id').lean()
      if (restaurant) await socket.join(restaurantRoom(restaurant._id))
    }
    if (user.role === 'admin') await socket.join(adminRoom())
    if (user.role === 'rider') {
      const rider = await Rider.findOne({ userId: user._id }).select('_id').lean()
      if (rider) await socket.join(riderRoom(rider._id))
    }

    socket.on('track:subscribe', async (payload = {}, ack) => {
      const orderId = typeof payload === 'string' ? payload : payload.orderId
      const respond = typeof ack === 'function' ? ack : () => {}
      try {
        const order = await Order.findById(orderId)
        if (!order) return respond({ success: false, message: 'Order not found', error: { code: 'ORDER_NOT_FOUND' } })
        const allowed = await canTrackOrder(user, order)
        if (!allowed) {
          return respond({ success: false, message: 'You are not allowed to track this order', error: { code: 'TRACKING_FORBIDDEN' } })
        }
        await socket.join(orderRoom(orderId))
        const snapshot = await buildTrackingSnapshot(orderId)
        socket.emit('tracking:snapshot', snapshot)
        return respond({ success: true, data: snapshot })
      } catch (error) {
        return respond({ success: false, message: 'Could not subscribe to tracking', error: { code: 'TRACKING_FAILED' } })
      }
    })

    socket.on('track:unsubscribe', async (payload = {}) => {
      const orderId = typeof payload === 'string' ? payload : payload.orderId
      if (orderId) await socket.leave(orderRoom(orderId))
    })

    socket.on('rider:subscribe', async (_payload, ack) => {
      const respond = typeof ack === 'function' ? ack : () => {}
      if (user.role !== 'rider') return respond({ success: false, error: { code: 'ROLE_FORBIDDEN' } })
      const rider = await Rider.findOne({ userId: user._id }).select('_id')
      if (!rider) return respond({ success: false, error: { code: 'RIDER_NOT_FOUND' } })
      await socket.join(riderRoom(rider._id))
      return respond({ success: true })
    })

    socket.on('admin:subscribe', async (_payload, ack) => {
      const respond = typeof ack === 'function' ? ack : () => {}
      if (user.role !== 'admin') return respond({ success: false, error: { code: 'ROLE_FORBIDDEN' } })
      await socket.join(adminRoom())
      return respond({ success: true })
    })
  })
}
