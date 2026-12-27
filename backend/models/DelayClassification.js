import mongoose from 'mongoose'
import { cleanJsonTransform } from '../utils/jsonTransform.js'

const delayClassificationSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
    reason: { type: String, required: true },
    confidence: { type: Number, required: true, min: 0, max: 1 },
    explanation: { type: String, default: '' },
    source: { type: String, enum: ['gemini', 'fallback'], default: 'fallback' },
    delayMinutes: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    toJSON: { transform: cleanJsonTransform },
  },
)

delayClassificationSchema.index({ createdAt: -1 })
delayClassificationSchema.index({ reason: 1, createdAt: -1 })

const DelayClassification = mongoose.model('DelayClassification', delayClassificationSchema)
export default DelayClassification
