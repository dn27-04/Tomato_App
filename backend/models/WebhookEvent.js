import mongoose from 'mongoose'

/** Processed provider webhook IDs, stored for replay protection and idempotency. */
const webhookEventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true },
    type: { type: String, required: true },
    processedAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
)

webhookEventSchema.index({ processedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 })

const WebhookEvent = mongoose.model('WebhookEvent', webhookEventSchema)
export default WebhookEvent
