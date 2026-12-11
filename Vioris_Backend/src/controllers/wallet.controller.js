const {
  createPayOSTopupLink,
  getPayOSOrderInfo,
  cancelPayOSOrder,
  handlePayOSWebhook,
  getUserWallet,
  createGlobalStripeCheckout,
  handleGlobalStripeWebhook,
  createStripeTopupSession,
  confirmStripeTopupSession,
} = require('../services/wallet.service');
const { getPayOSClient } = require('../config/payos');

async function createPayOSOrderHandler(req, res) {
  try {
    const result = await createPayOSTopupLink({
      ...(req.body || {}),
      userId: req.user.id,
    });
    return res.status(200).json({ error: 0, message: 'Success', ...result });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      error: -1,
      message: err.message || 'Failed to create PayOS order',
      data: null,
    });
  }
}

async function getPayOSOrderHandler(req, res) {
  try {
    const order = await getPayOSOrderInfo(req.params.orderId);
    return res.status(200).json({ error: 0, message: 'ok', data: order });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      error: -1,
      message: err.message || 'failed',
      data: null,
    });
  }
}

async function cancelPayOSOrderHandler(req, res) {
  try {
    const order = await cancelPayOSOrder(
      req.params.orderId,
      req.body?.cancellationReason
    );
    return res.status(200).json({ error: 0, message: 'ok', data: order });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      error: -1,
      message: err.message || 'failed',
      data: null,
    });
  }
}

async function confirmPayOSWebhookHandler(req, res) {
  try {
    const payOS = getPayOSClient();
    if (!payOS) {
      return res.status(400).json({
        error: -1,
        message: 'PayOS keys not configured in .env',
      });
    }
    await payOS.confirmWebhook(req.body?.webhookUrl);
    return res.status(200).json({ error: 0, message: 'ok', data: null });
  } catch (err) {
    return res.status(500).json({ error: -1, message: err.message, data: null });
  }
}

async function payosWebhookHandler(req, res) {
  try {
    const result = await handlePayOSWebhook(req.body || {});
    return res.status(200).json({ error: 0, message: 'Ok', ...result });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      error: -1,
      message: err.message,
    });
  }
}

async function getMyWalletHandler(req, res) {
  try {
    const data = await getUserWallet(req.user.id);
    return res.status(200).json({ success: true, ...data });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

async function getWalletHandler(req, res) {
  try {
    if (req.user.id !== req.params.userId && req.user.tier !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: cannot inspect another user wallet',
      });
    }
    const data = await getUserWallet(req.params.userId);
    return res.status(200).json({ success: true, ...data });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

async function createGlobalCheckoutHandler(req, res) {
  try {
    const result = await createGlobalStripeCheckout({
      ...(req.body || {}),
      userId: req.user.id,
    });
    return res.status(200).json({
      error: 0,
      success: true,
      message: 'Success',
      ...result,
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      error: -1,
      success: false,
      message: err.message || 'Failed to create Stripe Checkout session',
      data: null,
    });
  }
}

async function globalStripeWebhookHandler(req, res) {
  try {
    const signature = req.headers['stripe-signature'];
    const result = await handleGlobalStripeWebhook(req.body, signature);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      received: false,
      error: err.message,
    });
  }
}

async function createStripeOrderHandler(req, res) {
  try {
    const result = await createStripeTopupSession({
      ...(req.body || {}),
      userId: req.user.id,
    });
    return res.status(200).json({ error: 0, message: 'Success', ...result });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      error: -1,
      message: err.message || 'Failed to create Stripe test session',
      data: null,
    });
  }
}

async function confirmStripeOrderHandler(req, res) {
  try {
    const result = await confirmStripeTopupSession({
      ...(req.body || {}),
      userId: req.user.id,
    });
    return res.status(200).json({ error: 0, message: 'Confirmed', ...result });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      error: -1,
      message: err.message || 'Failed to confirm Stripe test session',
      data: null,
    });
  }
}

module.exports = {
  createPayOSOrderHandler,
  getPayOSOrderHandler,
  cancelPayOSOrderHandler,
  confirmPayOSWebhookHandler,
  payosWebhookHandler,
  getMyWalletHandler,
  getWalletHandler,
  createGlobalCheckoutHandler,
  globalStripeWebhookHandler,
  createStripeOrderHandler,
  confirmStripeOrderHandler,
};
