const express = require('express');
const {
  createPayOSOrderHandler,
  getPayOSOrderHandler,
  cancelPayOSOrderHandler,
  confirmPayOSWebhookHandler,
  payosWebhookHandler,
  getWalletHandler,
  createStripeOrderHandler,
  confirmStripeOrderHandler,
} = require('../controllers/wallet.controller');

const router = express.Router();

router.post('/payos/create', createPayOSOrderHandler);
router.post('/payos/confirm-webhook', confirmPayOSWebhookHandler);
router.post('/payos/webhook', payosWebhookHandler);
router.get('/payos/:orderId', getPayOSOrderHandler);
router.put('/payos/:orderId', cancelPayOSOrderHandler);
router.post('/stripe/create', createStripeOrderHandler);
router.post('/stripe/confirm', confirmStripeOrderHandler);
router.get('/:userId', getWalletHandler);

module.exports = router;

