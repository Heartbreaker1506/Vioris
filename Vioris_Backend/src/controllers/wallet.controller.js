const {
  createPayOSTopupLink,
  getPayOSOrderInfo,
  cancelPayOSOrder,
  handlePayOSWebhook,
  confirmPayOSTopup,
  getUserWallet,
  createGlobalStripeCheckout,
  handleGlobalStripeWebhook,
  createStripeTopupSession,
  confirmStripeTopupSession,
} = require('../services/wallet.service');
const { getPayOSClient } = require('../config/payos');
const {
  resolveStatusCode,
  formatSafeErrorMessage,
  sendControllerError,
} = require('../middleware/error.middleware');

function sendGatewayError(res, err, fallbackMessage) {
  const status = resolveStatusCode(err);
  if (status >= 500) {
    console.error(`[Wallet Error ${status}]`, err?.message || err);
  }
  return res.status(status).json({
    error: -1,
    success: false,
    message: formatSafeErrorMessage(err, status, fallbackMessage),
    data: null,
  });
}

async function createPayOSOrderHandler(req, res) {
  try {
    const result = await createPayOSTopupLink({
      ...(req.body || {}),
      userId: req.user.id,
    });
    return res.status(200).json({ error: 0, message: 'Success', ...result });
  } catch (err) {
    return sendGatewayError(res, err, 'Failed to create PayOS order');
  }
}

async function getPayOSOrderHandler(req, res) {
  try {
    const order = await getPayOSOrderInfo(req.params.orderId);
    return res.status(200).json({ error: 0, message: 'ok', data: order });
  } catch (err) {
    return sendGatewayError(res, err, 'Failed to fetch PayOS order');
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
    return sendGatewayError(res, err, 'Failed to cancel PayOS order');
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
    return sendGatewayError(res, err, 'Failed to confirm PayOS webhook');
  }
}

async function confirmPayOSOrderHandler(req, res) {
  try {
    const orderCode = req.body?.orderCode || req.params?.orderId;
    const result = await confirmPayOSTopup({
      userId: req.user.id,
      orderCode,
    });
    return res.status(200).json({ error: 0, message: 'Confirmed', ...result });
  } catch (err) {
    return sendGatewayError(res, err, 'Failed to confirm PayOS order');
  }
}

async function payosWebhookHandler(req, res) {
  try {
    const result = await handlePayOSWebhook(req.body || {});
    return res.status(200).json({ error: 0, message: 'Ok', ...result });
  } catch (err) {
    const status = err.statusCode || 400;
    return res.status(status).json({
      error: -1,
      message: formatSafeErrorMessage(err, status, 'Invalid PayOS webhook'),
    });
  }
}

async function getMyWalletHandler(req, res) {
  try {
    const data = await getUserWallet(req.user.id);
    return res.status(200).json({ success: true, ...data });
  } catch (err) {
    return sendControllerError(res, err, 'Failed to fetch wallet');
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
    return sendControllerError(res, err, 'Failed to fetch wallet');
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
    return sendGatewayError(res, err, 'Failed to create Stripe Checkout session');
  }
}

async function globalStripeWebhookHandler(req, res) {
  try {
    const signature = req.headers['stripe-signature'];
    const result = await handleGlobalStripeWebhook(req.body, signature);
    return res.status(200).json(result);
  } catch (err) {
    const status = err.statusCode || 400;
    return res.status(status).json({
      received: false,
      error: formatSafeErrorMessage(err, status, 'Stripe webhook rejected'),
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
    return sendGatewayError(res, err, 'Failed to create Stripe test session');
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
    return sendGatewayError(res, err, 'Failed to confirm Stripe test session');
  }
}

module.exports = {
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
};
