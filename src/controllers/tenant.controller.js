const ConnectedPage = require('../models/ConnectedPage');
const Conversation = require('../models/Conversation');
const Customer = require('../models/Customer');
const Order = require('../models/Order');
const Tenant = require('../models/Tenant');
const WalletTransaction = require('../models/WalletTransaction');
const UsageEvent = require('../models/UsageEvent');
const billing = require('../services/billing.service');

async function listPages(req, res) {
  try {
    const tenantId = (req.query.tenantId || '').trim();
    const filter = tenantId ? { tenantId } : {};
    const pages = await ConnectedPage.find(filter)
      .select('-pageAccessToken')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ pages });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function connectPage(req, res) {
  try {
    const { tenantId, pageId, pageName, pageAccessToken } = req.body || {};
    if (!tenantId || !pageId || !pageName || !pageAccessToken) {
      return res.status(400).json({
        error: 'tenantId, pageId, pageName, and pageAccessToken are required.',
      });
    }

    const page = await ConnectedPage.findOneAndUpdate(
      { pageId: String(pageId).trim() },
      {
        $set: {
          tenantId: String(tenantId).trim(),
          pageName: String(pageName).trim(),
          pageAccessToken: String(pageAccessToken).trim(),
          isActive: true,
        },
      },
      { upsert: true, new: true }
    ).lean();

    return res.status(200).json({
      ok: true,
      page: {
        tenantId: page.tenantId,
        pageId: page.pageId,
        pageName: page.pageName,
        isActive: page.isActive,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

async function listConversations(req, res) {
  try {
    const tenantId = (req.query.tenantId || '').trim();
    const leadStatus = (req.query.leadStatus || '').trim();
    const filter = {};
    if (tenantId) filter.tenantId = tenantId;
    if (leadStatus) filter.leadStatus = leadStatus;
    const conversations = await Conversation.find(filter)
      .sort({ lastMessageAt: -1 })
      .limit(100)
      .lean();
    res.json({ conversations });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function listOrders(req, res) {
  try {
    const tenantId = (req.query.tenantId || '').trim();
    const filter = tenantId ? { tenantId } : {};
    const orders = await Order.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function listCustomers(req, res) {
  try {
    const tenantId = (req.query.tenantId || '').trim();
    const leadStatus = (req.query.leadStatus || '').trim();
    const filter = {};
    if (tenantId) filter.tenantId = tenantId;
    if (leadStatus) filter.leadStatus = leadStatus;
    const customers = await Customer.find(filter)
      .sort({ lastSeenAt: -1 })
      .limit(100)
      .lean();
    res.json({ customers });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getTenantConfig(req, res) {
  try {
    const tenantId = (req.query.tenantId || '').trim();
    if (!tenantId) {
      return res.status(400).json({ error: 'tenantId is required.' });
    }
    const tenant = await Tenant.findOne({ tenantId }).lean();
    if (!tenant) {
      return res.status(404).json({ error: 'Tenant not found.' });
    }
    return res.json({
      tenant: {
        tenantId: tenant.tenantId,
        businessName: tenant.businessName,
        plan: tenant.plan,
        isActive: tenant.isActive,
        usePlatformApiKey: Boolean(tenant.usePlatformApiKey),
        hasOwnGeminiKey: Boolean(tenant.geminiApiKey),
        fraudCheckEnabled: Boolean(tenant.fraudCheckEnabled),
        monthlyMessageLimit: tenant.monthlyMessageLimit ?? 1000,
        monthlyMessagesUsed: tenant.monthlyMessagesUsed ?? 0,
        prepaidBudgetBdt: tenant.prepaidBudgetBdt ?? 0,
        spentBdt: tenant.spentBdt ?? 0,
        costPerMessageBdt: tenant.costPerMessageBdt ?? 0.5,
        enforceBudgetCap: Boolean(tenant.enforceBudgetCap),
        adminWhatsappNumber: tenant.adminWhatsappNumber || '',
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

async function updateTenantConfig(req, res) {
  try {
    const {
      tenantId,
      businessName,
      plan,
      geminiApiKey,
      usePlatformApiKey,
      fraudCheckEnabled,
      monthlyMessageLimit,
      prepaidBudgetBdt,
      costPerMessageBdt,
      enforceBudgetCap,
      billingMode,
      adminWhatsappNumber,
    } = req.body || {};

    if (!tenantId) {
      return res.status(400).json({ error: 'tenantId is required.' });
    }

    const updates = {};
    if (businessName !== undefined) updates.businessName = String(businessName).trim();
    if (plan !== undefined) updates.plan = String(plan).trim();
    if (geminiApiKey !== undefined) updates.geminiApiKey = String(geminiApiKey).trim();
    if (usePlatformApiKey !== undefined) updates.usePlatformApiKey = Boolean(usePlatformApiKey);
    if (fraudCheckEnabled !== undefined) updates.fraudCheckEnabled = Boolean(fraudCheckEnabled);
    if (monthlyMessageLimit !== undefined) updates.monthlyMessageLimit = Number(monthlyMessageLimit) || 0;
    if (prepaidBudgetBdt !== undefined) updates.prepaidBudgetBdt = Number(prepaidBudgetBdt) || 0;
    if (costPerMessageBdt !== undefined) updates.costPerMessageBdt = Number(costPerMessageBdt) || 0;
    if (enforceBudgetCap !== undefined) updates.enforceBudgetCap = Boolean(enforceBudgetCap);
    if (billingMode !== undefined) {
      if (!['free', 'byo', 'managed'].includes(billingMode)) {
        return res.status(400).json({ error: 'billingMode must be free, byo or managed.' });
      }
      updates.billingMode = billingMode;
    }
    if (adminWhatsappNumber !== undefined) updates.adminWhatsappNumber = String(adminWhatsappNumber).trim();

    const tenant = await Tenant.findOneAndUpdate(
      { tenantId: String(tenantId).trim() },
      { $set: updates },
      { upsert: true, returnDocument: 'after' }
    ).lean();

    return res.json({
      ok: true,
      tenant: {
        tenantId: tenant.tenantId,
        businessName: tenant.businessName,
        plan: tenant.plan,
        usePlatformApiKey: Boolean(tenant.usePlatformApiKey),
        hasOwnGeminiKey: Boolean(tenant.geminiApiKey),
        fraudCheckEnabled: Boolean(tenant.fraudCheckEnabled),
        monthlyMessageLimit: tenant.monthlyMessageLimit ?? 1000,
        monthlyMessagesUsed: tenant.monthlyMessagesUsed ?? 0,
        prepaidBudgetBdt: tenant.prepaidBudgetBdt ?? 0,
        spentBdt: tenant.spentBdt ?? 0,
        costPerMessageBdt: tenant.costPerMessageBdt ?? 0.5,
        enforceBudgetCap: Boolean(tenant.enforceBudgetCap),
        adminWhatsappNumber: tenant.adminWhatsappNumber || '',
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

async function getWallet(req, res) {
  try {
    const tenantId = (req.query.tenantId || '').trim();
    if (!tenantId) return res.status(400).json({ error: 'tenantId is required.' });

    const tenant = await Tenant.findOne({ tenantId }).lean();
    if (!tenant) return res.status(404).json({ error: 'Tenant not found.' });

    const since = new Date();
    since.setDate(1);
    since.setHours(0, 0, 0, 0);

    const [transactions, usage] = await Promise.all([
      WalletTransaction.find({ tenantId }).sort({ createdAt: -1 }).limit(50).lean(),
      UsageEvent.aggregate([
        { $match: { tenantId, createdAt: { $gte: since } } },
        { $group: { _id: '$kind', count: { $sum: 1 }, costBdt: { $sum: '$costBdt' } } },
      ]),
    ]);

    return res.json({
      billingMode: tenant.billingMode || 'free',
      walletBalanceBdt: tenant.walletBalanceBdt || 0,
      costPerMessageBdt: tenant.costPerMessageBdt ?? 0.5,
      usageThisMonth: usage,
      transactions,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

// Manual/admin top-up. Requires SAAS_API_SECRET to be configured (never open).
// In production this is replaced by a verified payment-gateway webhook.
async function adminTopUpWallet(req, res) {
  try {
    if (!process.env.SAAS_API_SECRET?.trim()) {
      return res.status(403).json({ error: 'Top-up disabled: SAAS_API_SECRET is not configured.' });
    }
    const { tenantId, amountBdt, ref, reason } = req.body || {};
    if (!tenantId || !amountBdt || !ref) {
      return res.status(400).json({ error: 'tenantId, amountBdt and unique ref are required.' });
    }
    const result = await billing.topUp(
      String(tenantId).trim(),
      Number(amountBdt),
      String(ref).trim(),
      reason ? String(reason).trim() : 'admin_topup'
    );
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
}

module.exports = {
  listPages,
  connectPage,
  listConversations,
  listOrders,
  listCustomers,
  getTenantConfig,
  updateTenantConfig,
  getWallet,
  adminTopUpWallet,
};
