const mongoose = require('mongoose');

// Append-only metering record. Source of truth for usage reports and billing.
const usageEventSchema = new mongoose.Schema(
  {
    tenantId: { type: String, required: true, index: true, trim: true },
    channel: { type: String, enum: ['messenger', 'whatsapp'], required: true },
    kind: {
      type: String,
      enum: ['ai_reply', 'voice_reply', 'fraud_check', 'blocked'],
      required: true,
    },
    billingMode: { type: String, enum: ['free', 'byo', 'managed'], default: 'free' },
    costBdt: { type: Number, default: 0 },
    note: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

usageEventSchema.index({ tenantId: 1, createdAt: -1 });
// Keep raw usage for 400 days
usageEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 400 * 24 * 60 * 60 });

module.exports = mongoose.model('UsageEvent', usageEventSchema);
