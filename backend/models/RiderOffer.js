import mongoose from 'mongoose'
import { cleanJsonTransform } from '../utils/jsonTransform.js'
import { OFFER_STATUS } from '../utils/constants.js'

const riderOfferSchema = new mongoose.Schema(
  {
    riderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Rider', required: true, index: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    status: { type: String, enum: Object.values(OFFER_STATUS), default: OFFER_STATUS.PENDING, index: true },
    expiresAt: { type: Date, required: true },
    acceptedAt: { type: Date, default: null },
    respondedAt: { type: Date, default: null },
    distanceKm: { type: Number, default: 0 },
    etaMinutes: { type: Number, default: 0 },
    attempt: { type: Number, default: 0 },
    expiryReason: { type: String, default: '' },
  },
  {
    timestamps: true,
    toJSON: { transform: cleanJsonTransform },
  },
)

// A rider sees an order at most once.
riderOfferSchema.index({ orderId: 1, riderId: 1 }, { unique: true })
// At most one open offer per order, enforced by MongoDB itself.
riderOfferSchema.index(
  { orderId: 1 },
  { unique: true, partialFilterExpression: { status: OFFER_STATUS.PENDING }, name: 'one_pending_offer_per_order' },
)
// Expired offer history is cleaned up one week after expiration.
riderOfferSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 7 })
riderOfferSchema.index({ riderId: 1, status: 1, expiresAt: 1 })

const RiderOffer = mongoose.model('RiderOffer', riderOfferSchema)
export default RiderOffer
