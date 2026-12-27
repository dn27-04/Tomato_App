import mongoose from 'mongoose'
import { cleanJsonTransform } from '../utils/jsonTransform.js'
import { env } from '../config/env.js'

const riderSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    currentLocation: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [0, 0] },
    },
    capacity: { type: Number, default: env.RIDER_CAPACITY_DEFAULT, min: 1, max: 20 },
    // Atomic counters: activeOrders is incremented only while activeOrders < capacity.
    activeOrders: { type: Number, default: 0, min: 0 },
    availability: { type: String, enum: ['online', 'offline'], default: 'offline', index: true },
    lastLocationUpdate: { type: Date, default: null },
    totalDeliveries: { type: Number, default: 0, min: 0 },
    vehicle: { type: String, default: 'Bike', trim: true },
  },
  {
    timestamps: true,
    toJSON: { transform: cleanJsonTransform },
  },
)

riderSchema.index({ currentLocation: '2dsphere' })
riderSchema.index({ availability: 1, lastLocationUpdate: -1, activeOrders: 1 })

riderSchema.virtual('isAtCapacity').get(function isAtCapacity() {
  return this.activeOrders >= this.capacity
})

riderSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    cleanJsonTransform(_doc, ret)
    ret.isAtCapacity = ret.activeOrders >= ret.capacity
    return ret
  },
})

const Rider = mongoose.model('Rider', riderSchema)
export default Rider
