const mongoose = require('mongoose');

const customerSchema = new mongoose.Schema(
  {
    tenantId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
      index: true,
    },
    name: {
      type: String,
      default: '',
      trim: true,
    },
    messengerPsids: {
      type: [String],
      default: [],
      index: true,
    },
    whatsappNumbers: {
      type: [String],
      default: [],
      index: true,
    },
    adReferralIds: {
      type: [String],
      default: [],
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
    firstChannel: {
      type: String,
      enum: ['messenger', 'whatsapp'],
      default: 'messenger',
    },
    lastChannel: {
      type: String,
      enum: ['messenger', 'whatsapp'],
      default: 'messenger',
    },
    lastSeenAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

customerSchema.index({ tenantId: 1, phone: 1 });

module.exports = mongoose.model('Customer', customerSchema);
