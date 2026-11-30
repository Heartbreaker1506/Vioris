const express = require('express');
const {
  createPayOSOrderHandler,
  getPayOSOrderHandler,
  cancelPayOSOrderHandler,
  confirmPayOSWebhookHandler,
  payosWebhookHandler,
  getWalletHandler,
} = require('../controllers/wallet.controller');

const router = express.Router();

router.post('/payos/create', createPayOSOrderHandler);
router.post('/payos/confirm-webhook', confirmPayOSWebhookHandler);
router.post('/payos/webhook', payosWebhookHandler);
router.get('/payos/:orderId', getPayOSOrderHandler);
router.put('/payos/:orderId', cancelPayOSOrderHandler);
router.get('/:userId', getWalletHandler);

module.exports = router;

