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

module.exports = {
  listPages,
  connectPage,
  listConversations,
  listOrders,
  listCustomers,
};
