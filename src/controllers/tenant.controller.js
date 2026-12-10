const ConnectedPage = require('../models/ConnectedPage');
const Conversation = require('../models/Conversation');
const Customer = require('../models/Customer');
const Order = require('../models/Order');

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

module.exports = {
  listPages,
  connectPage,
  listConversations,
  listOrders,
  listCustomers,
  getTenantConfig,
  updateTenantConfig,
};
