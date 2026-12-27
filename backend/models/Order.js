import mongoose from 'mongoose'
import { cleanJsonTransform, cleanSubdocumentTransform } from '../utils/jsonTransform.js'
import { ORDER_STATUS, PAYMENT_STATUS, ACTIVE_ORDER_STATUSES } from '../utils/constants.js'

const orderItemSchema = new mongoose.Schema(
  {
    menuItemId: { type: mongoose.Schema.Types.ObjectId, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1, max: 50 },
    image: { type: String, default: '' },
  },
  { _id: false },
)

const timelineSchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    at: { type: Date, default: Date.now },
    byRole: { type: String, default: 'system' },
    byId: { type: mongoose.Schema.Types.ObjectId, default: null },
    note: { type: String, default: '' },
  },
  { _id: false },
)

const orderSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true, index: true },
    riderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Rider', default: null, index: true },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: { validator: (items) => items.length > 0, message: 'An order needs at least one item' },
    },
    subtotal: { type: Number, required: true, min: 0 },
    deliveryFee: { type: Number, required: true, min: 0, default: 0 },
    tax: { type: Number, required: true, min: 0, default: 0 },
    total: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    status: {
      type: String,
      enum: Object.values(ORDER_STATUS),
      default: ORDER_STATUS.PLACED,
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: Object.values(PAYMENT_STATUS),
      default: PAYMENT_STATUS.PENDING,
      index: true,
    },
    paymentMethod: { type: String, default: 'mock' },
    deliveryAddress: { type: String, required: true, trim: true, maxlength: 400 },
    deliveryLocation: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true },
    },
    estimatedDeliveryTime: { type: Date, required: true },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 128 },
    // Internal dispatch progress: idle -> waiting -> offered -> assigned | exhausted
    dispatchStatus: {
      type: String,
      enum: ['idle', 'waiting', 'offered', 'assigned', 'exhausted'],
      default: 'idle',
    },
    dispatchAttempts: { type: Number, default: 0 },
    acceptedAt: { type: Date, default: null },
    readyAt: { type: Date, default: null },
    assignedAt: { type: Date, default: null },
    pickedUpAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancellationReason: { type: String, default: '' },
    cancelledByRole: { type: String, default: '' },
    timeline: { type: [timelineSchema], default: [] },
  },
  {
    timestamps: true,
    toJSON: { transform: cleanJsonTransform },
  },
)

orderSchema.index({ customerId: 1, idempotencyKey: 1 }, { unique: true })
orderSchema.index({ customerId: 1, createdAt: -1 })
orderSchema.index({ restaurantId: 1, status: 1, createdAt: -1 })
orderSchema.index({ riderId: 1, status: 1, createdAt: -1 })
orderSchema.index({ status: 1, createdAt: -1 })
orderSchema.index({ deliveryLocation: '2dsphere' })
orderSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 365 * 5 })

orderSchema.virtual('isActive').get(function isActive() {
  return ACTIVE_ORDER_STATUSES.includes(this.status)
})

const Order = mongoose.model('Order', orderSchema)
export { orderItemSchema, cleanSubdocumentTransform }
export default Order
