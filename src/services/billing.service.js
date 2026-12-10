const crypto = require('crypto');
const Tenant = require('../models/Tenant');
const WalletTransaction = require('../models/WalletTransaction');
const UsageEvent = require('../models/UsageEvent');

function round2(n) {
  return Math.round(n * 100) / 100;
}

function isManaged(tenant) {
  return tenant?.billingMode === 'managed';
}

/**
 * Atomically reserve `amountBdt` from a managed wallet BEFORE a billable action.
 * The balance condition lives inside the update, so concurrent messages can never
 * push the wallet below zero.
 * Returns { ok, charged, balance }.
 */
async function reserve(tenant, amountBdt, reason = 'ai_reply') {
  if (!isManaged(tenant)) return { ok: true, charged: 0 };
  const amount = round2(Number(amountBdt) || 0);
  if (amount <= 0) return { ok: true, charged: 0 };

  const updated = await Tenant.findOneAndUpdate(
    { _id: tenant._id, walletBalanceBdt: { $gte: amount } },
    { $inc: { walletBalanceBdt: -amount } },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) return { ok: false, charged: 0, balance: tenant.walletBalanceBdt || 0 };

  await WalletTransaction.create({
    tenantId: tenant.tenantId,
    type: 'debit',
    amountBdt: -amount,
    balanceAfterBdt: updated.walletBalanceBdt,
    reason,
    ref: `debit_${crypto.randomUUID()}`,
  }).catch(() => {});

  return { ok: true, charged: amount, balance: updated.walletBalanceBdt };
}

async function refund(tenant, amountBdt, reason = 'refund') {
  const amount = round2(Number(amountBdt) || 0);
  if (!isManaged(tenant) || amount <= 0) return;
  const updated = await Tenant.findOneAndUpdate(
    { _id: tenant._id },
    { $inc: { walletBalanceBdt: amount } },
    { returnDocument: 'after' }
  ).lean();
  if (!updated) return;
  await WalletTransaction.create({
    tenantId: tenant.tenantId,
    type: 'refund',
    amountBdt: amount,
    balanceAfterBdt: updated.walletBalanceBdt,
    reason,
    ref: `refund_${crypto.randomUUID()}`,
  }).catch(() => {});
}

/**
 * Credit the wallet (after a verified payment). `ref` is the gateway transaction id;
 * the unique index makes repeated webhooks idempotent.
 */
async function topUp(tenantId, amountBdt, ref, reason = 'topup') {
  const amount = round2(Number(amountBdt) || 0);
  if (amount <= 0) throw new Error('Top-up amount must be positive.');
  if (!ref) throw new Error('A unique payment reference is required.');

  const existing = await WalletTransaction.findOne({ tenantId, ref }).lean();
  if (existing) return { duplicate: true, balance: existing.balanceAfterBdt };

  const updated = await Tenant.findOneAndUpdate(
    { tenantId },
    { $inc: { walletBalanceBdt: amount } },
    { returnDocument: 'after' }
  ).lean();
  if (!updated) throw new Error('Tenant not found.');

  try {
    await WalletTransaction.create({
      tenantId,
      type: 'topup',
      amountBdt: amount,
      balanceAfterBdt: updated.walletBalanceBdt,
      reason,
      ref,
    });
  } catch (err) {
    if (err.code === 11000) {
      // Lost a race with a duplicate webhook: undo our increment.
      await Tenant.updateOne({ tenantId }, { $inc: { walletBalanceBdt: -amount } });
      return { duplicate: true };
    }
    throw err;
  }
  return { duplicate: false, balance: updated.walletBalanceBdt };
}

function recordUsage({ tenant, channel, kind, costBdt = 0, note = '' }) {
  return UsageEvent.create({
    tenantId: tenant?.tenantId || 'default-tenant',
    channel,
    kind,
    billingMode: tenant?.billingMode || 'free',
    costBdt,
    note,
  }).catch(() => {});
}

module.exports = { reserve, refund, topUp, recordUsage, isManaged };
