const express = require('express');
const {
  createPayOSOrderHandler,
  getPayOSOrderHandler,
  cancelPayOSOrderHandler,
  confirmPayOSWebhookHandler,
  confirmPayOSOrderHandler,
  payosWebhookHandler,
  getMyWalletHandler,
  getWalletHandler,
  createGlobalCheckoutHandler,
  globalStripeWebhookHandler,
  createStripeOrderHandler,
  confirmStripeOrderHandler,
} = require('../controllers/wallet.controller');
const { requireAuth } = require('../middleware/auth.middleware');

const router = express.Router();

// Global Stripe Checkout + Webhook (webhook uses express.raw mounted in server.js)
router.post('/global/create-checkout', requireAuth, createGlobalCheckoutHandler);
router.post('/global/webhook', globalStripeWebhookHandler);

// PayOS VietQR
router.post('/payos/create', requireAuth, createPayOSOrderHandler);
router.post('/payos/confirm', requireAuth, confirmPayOSOrderHandler);
router.post('/payos/confirm-webhook', requireAuth, confirmPayOSWebhookHandler);
router.post('/payos/webhook', payosWebhookHandler);
router.get('/payos/:orderId', requireAuth, getPayOSOrderHandler);
router.put('/payos/:orderId', requireAuth, cancelPayOSOrderHandler);

// Internal Sandbox Stripe Helpers (disabled in production)
router.post('/stripe/create', requireAuth, createStripeOrderHandler);
router.post('/stripe/confirm', requireAuth, confirmStripeOrderHandler);

// Authenticated Wallet Profiles
router.get('/me', requireAuth, getMyWalletHandler);
router.get('/:userId', requireAuth, getWalletHandler);

module.exports = router;
