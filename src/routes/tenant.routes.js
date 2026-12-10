const express = require('express');
const {
  listPages,
  connectPage,
  listConversations,
  listOrders,
  listCustomers,
  getTenantConfig,
  updateTenantConfig,
  getWallet,
  adminTopUpWallet,
} = require('../controllers/tenant.controller');

const router = express.Router();

router.use((req, res, next) => {
  const secret = process.env.SAAS_API_SECRET?.trim();
  if (!secret) return next();
  const provided = req.headers['x-saas-secret'] || req.headers.authorization?.replace('Bearer ', '');
  if (provided !== secret) {
    return res.status(401).json({ error: 'Unauthorized SaaS API request.' });
  }
  return next();
});

router.get('/pages', listPages);
router.post('/pages/connect', connectPage);
router.get('/conversations', listConversations);
router.get('/orders', listOrders);
router.get('/customers', listCustomers);
router.get('/tenants/config', getTenantConfig);
router.post('/tenants/config', updateTenantConfig);
router.get('/wallet', getWallet);
router.post('/wallet/topup', adminTopUpWallet);

module.exports = router;
