import Payment from '../models/Payment.js'
import Order from '../models/Order.js'
import { asyncHandler } from '../utils/ApiError.js'
import { paginated, paginationFromQuery } from '../utils/jsonTransform.js'
import { mockCheckout, processWebhookEvent } from '../services/paymentService.js'

/**
 * POST /api/payments/webhook
 * X-Signature: t=<unix seconds>,v1=<hmac sha256 hex of "<t>.<raw body>">
 * The raw body captured by express.json({ verify }) is used for verification.
 */
export const paymentWebhook = asyncHandler(async (req, res) => {
  const rawBody = req.rawBody !== undefined ? req.rawBody : Buffer.from('')
  const result = await processWebhookEvent({
    rawBody,
    signature: req.get('X-Signature'),
  })
  res.json({
    success: true,
    message: result.duplicate ? 'Webhook already processed (idempotent)' : 'Webhook processed',
    ...result,
  })
})

/** Server-side mock provider checkout. The browser sends only the order id. */
export const payWithMockProvider = asyncHandler(async (req, res) => {
  const result = await mockCheckout({ orderId: req.body.orderId, customerId: req.user._id })
  res.json({
    success: true,
    message: result.alreadyPaid ? 'Order is already paid' : 'Payment confirmed',
    ...result,
  })
})

export const getMyPayments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paginationFromQuery(req.query, { page: 1, limit: 20, maxLimit: 100 })
  const orders = await Order.find({ customerId: req.user._id })
    .sort({ createdAt: -1 })
    .select('_id total currency status paymentStatus restaurantId createdAt')
    .populate('restaurantId', 'name')
    .lean({ virtuals: true })
  const orderIds = orders.map((o) => o._id)
  const orderMap = new Map(orders.map((o) => [String(o._id), o]))
  const [payments, total] = await Promise.all([
    Payment.find({ orderId: { $in: orderIds } }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean({ virtuals: true }),
    Payment.countDocuments({ orderId: { $in: orderIds } }),
  ])
  const shaped = payments.map((payment) => {
    const order = orderMap.get(String(payment.orderId))
    return {
      id: String(payment._id),
      orderId: String(payment.orderId),
      amount: payment.amount,
      currency: payment.currency,
      paymentStatus: payment.paymentStatus,
      provider: payment.provider,
      webhookEventId: payment.webhookEventId || null,
      paidAt: payment.paidAt,
      refundedAt: payment.refundedAt,
      createdAt: payment.createdAt,
      orderStatus: order?.status || null,
      restaurantName: order?.restaurantId?.name || '',
      orderTotal: order?.total ?? payment.amount,
    }
  })
  res.json({ success: true, payments: shaped, ...paginated(shaped, total, page, limit).pagination, pagination: paginated(shaped, total, page, limit).pagination })
})
