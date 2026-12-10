const mongoose = require('mongoose');

const tenantSchema = new mongoose.Schema(
  {
    tenantId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    businessName: {
      type: String,
      required: true,
      trim: true,
    },
    plan: {
      type: String,
      required: true,
      default: 'free',
      trim: true,
    },
    creditBalance: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    businessSummary: {
      type: String,
      default: '',
      trim: true,
    },
    productsSummary: {
      type: String,
      default: '',
      trim: true,
    },
    brandTone: {
      type: String,
      default: 'Natural friendly Bangladeshi shop manager (never mention AI)',
      trim: true,
    },
    adminWhatsappNumber: {
      type: String,
      default: '',
      trim: true,
    },
    geminiApiKey: {
      type: String,
      default: '',
      trim: true,
    },
    usePlatformApiKey: {
      type: Boolean,
      default: false,
    },
    fraudCheckEnabled: {
      type: Boolean,
      default: false,
    },
    monthlyMessageLimit: {
      type: Number,
      default: 1000,
      min: 0,
    },
    monthlyMessagesUsed: {
      type: Number,
      default: 0,
      min: 0,
    },
    prepaidBudgetBdt: {
      type: Number,
      default: 0,
      min: 0,
    },
    spentBdt: {
      type: Number,
      default: 0,
      min: 0,
    },
    costPerMessageBdt: {
      type: Number,
      default: 0.5,
      min: 0,
    },
    enforceBudgetCap: {
      type: Boolean,
      default: false,
    },
    billingMode: {
      type: String,
      enum: ['free', 'byo', 'managed'],
      default: 'free',
    },
    walletBalanceBdt: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Tenant', tenantSchema);
