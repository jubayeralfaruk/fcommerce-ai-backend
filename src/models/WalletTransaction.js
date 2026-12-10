const mongoose = require('mongoose');

const walletTransactionSchema = new mongoose.Schema(
  {
    tenantId: { type: String, required: true, index: true, trim: true },
    type: {
      type: String,
      enum: ['topup', 'debit', 'refund', 'adjustment'],
      required: true,
    },
    amountBdt: { type: Number, required: true },
    balanceAfterBdt: { type: Number, required: true },
    reason: { type: String, default: '', trim: true },
    // Idempotency key (payment gateway txn id, or generated for debits)
    ref: { type: String, default: undefined, trim: true },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

walletTransactionSchema.index(
  { tenantId: 1, ref: 1 },
  { unique: true, partialFilterExpression: { ref: { $type: 'string' } } }
);

module.exports = mongoose.model('WalletTransaction', walletTransactionSchema);
