import mongoose from 'mongoose'
import { cleanJsonTransform } from '../utils/jsonTransform.js'

const paymentSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    paymentStatus: { type: String, enum: ['pending', 'paid', 'failed', 'refunded'], default: 'pending', index: true },
    provider: { type: String, default: 'mock' },
    webhookEventId: { type: String, unique: true, sparse: true },
    paidAt: { type: Date, default: null },
    refundedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: { transform: cleanJsonTransform },
  },
)

paymentSchema.index({ createdAt: -1 })

const Payment = mongoose.model('Payment', paymentSchema)
export default Payment
