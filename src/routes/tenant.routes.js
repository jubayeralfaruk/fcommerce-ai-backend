const express = require('express');
const {
  listPages,
  connectPage,
  listConversations,
  listOrders,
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

module.exports = router;
