const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema(
  {
    tenantId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    pageId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    senderId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    channel: {
      type: String,
      enum: ['messenger', 'whatsapp'],
      default: 'messenger',
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      default: null,
      index: true,
    },
    aiPausedUntil: {
      type: Date,
      default: null,
    },
    needsHuman: {
      type: Boolean,
      default: false,
    },
    humanReason: {
      type: String,
      default: '',
      trim: true,
    },
    leadStatus: {
      type: String,
      enum: ['new', 'interested', 'ordered', 'handoff'],
      default: 'new',
      index: true,
    },
    interestedProduct: {
      type: String,
      default: '',
      trim: true,
    },
    recentMessages: [
      {
        role: { type: String, enum: ['user', 'assistant'], required: true },
        text: { type: String, required: true },
        at: { type: Date, default: Date.now },
      },
    ],
    lastMessageAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// Auto-delete stale conversations after 30 days so MongoDB never bloats
conversationSchema.index(
  { lastMessageAt: 1 },
  { expireAfterSeconds: 30 * 24 * 60 * 60 }
);

conversationSchema.index(
  { tenantId: 1, pageId: 1, senderId: 1 },
  { unique: true }
);

module.exports = mongoose.model('Conversation', conversationSchema);
