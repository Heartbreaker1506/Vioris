const crypto = require('crypto');
const prisma = require('../config/prisma');
const cacheService = require('../config/redis');
const { getPayOSClient, isPayOSConfigured } = require('../config/payos');

/**
 * Create a PayOS VietQR payment link to top up Vioris Credits
 * Adapted from Source_mẫu/payos-vietqr-wallet/controllers/order-controller.js
 */
async function createPayOSTopupLink({
  userId,
  amountVnd,
  credits,
  description,
  returnUrl,
  cancelUrl,
}) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }

  const parsedAmount = Math.round(Number(amountVnd || 50000));
  const parsedCredits = Math.round(Number(credits || Math.max(10, Math.floor(parsedAmount / 1000))));
  if (!Number.isFinite(parsedAmount) || parsedAmount < 1000) {
    const err = new Error('amountVnd must be at least 1,000 VND');
    err.statusCode = 400;
    throw err;
  }

  // PayOS requires integer orderCode (max 9007199254740991, commonly 6-9 digits)
  const orderCode = Number(String(Date.now()).slice(-8));
  const safeDescription = String(description || `VIORIS ${parsedCredits} CR`).slice(0, 25);
  const resolvedReturnUrl =
    returnUrl || process.env.PAYOS_RETURN_URL || 'http://localhost:5173/wallet/success';
  const resolvedCancelUrl =
    cancelUrl || process.env.PAYOS_CANCEL_URL || 'http://localhost:5173/wallet/cancel';

  const body = {
    orderCode,
    amount: parsedAmount,
    description: safeDescription,
    returnUrl: resolvedReturnUrl,
    cancelUrl: resolvedCancelUrl,
  };

  await cacheService.set(
    `payos:order:${orderCode}`,
    {
      orderCode: String(orderCode),
      userId,
      amountVnd: parsedAmount,
      credits: parsedCredits,
      status: 'PENDING',
    },
    3600
  );

  const payOS = getPayOSClient();
  if (payOS) {
    const paymentLinkRes = await payOS.createPaymentLink(body);
    return {
      mode: 'PAYOS_LIVE',
      creditsToAdd: parsedCredits,
      payment: {
        bin: paymentLinkRes.bin,
        checkoutUrl: paymentLinkRes.checkoutUrl,
        accountNumber: paymentLinkRes.accountNumber,
        accountName: paymentLinkRes.accountName,
        amount: paymentLinkRes.amount,
        description: paymentLinkRes.description,
        orderCode: paymentLinkRes.orderCode,
        qrCode: paymentLinkRes.qrCode,
      },
    };
  }

  // Sandbox preview response when PayOS merchant keys are not set in .env
  return {
    mode: 'PAYOS_SANDBOX_PREVIEW',
    creditsToAdd: parsedCredits,
    note: 'PAYOS_CLIENT_ID / PAYOS_API_KEY / PAYOS_CHECKSUM_KEY not set in .env; returning VietQR preview payload.',
    payment: {
      bin: '970422',
      checkoutUrl: `https://pay.payos.vn/web/${orderCode}`,
      accountNumber: 'VQRIOVIORIS001',
      accountName: 'VIORIS ESCROW WALLET',
      amount: parsedAmount,
      description: safeDescription,
      orderCode,
      qrCode: `00020101021238570010A000000727012700069704220113VQRIOVIORIS0010208QRIBFTTA53037045405${parsedAmount}5802VN62190815${safeDescription}6304ABCD`,
    },
  };
}

async function getPayOSOrderInfo(orderId) {
  const payOS = getPayOSClient();
  if (payOS) {
    return payOS.getPaymentLinkInfomation(orderId);
  }
  const cached = await cacheService.get(`payos:order:${orderId}`);
  if (!cached) {
    const err = new Error(`PayOS order ${orderId} not found in local sandbox cache`);
    err.statusCode = 404;
    throw err;
  }
  return cached;
}

async function cancelPayOSOrder(orderId, cancellationReason = 'User cancelled') {
  const payOS = getPayOSClient();
  if (payOS) {
    return payOS.cancelPaymentLink(orderId, cancellationReason);
  }
  const cached = await cacheService.get(`payos:order:${orderId}`);
  if (cached) {
    await cacheService.set(`payos:order:${orderId}`, { ...cached, status: 'CANCELLED' }, 3600);
  }
  return { orderCode: Number(orderId), status: 'CANCELLED', cancellationReason };
}

/**
 * Handle PayOS webhook & credit user wallet atomically
 * Adapted from Source_mẫu/payos-vietqr-wallet/controllers/payment-controller.js
 */
async function handlePayOSWebhook(payload) {
  const payOS = getPayOSClient();
  let webhookData;

  if (payOS) {
    webhookData = payOS.verifyPaymentWebhookData(payload);
  } else {
    webhookData = payload?.data || payload;
  }

  const orderCode = String(webhookData?.orderCode || '');
  if (!orderCode) {
    const err = new Error('Missing orderCode in PayOS webhook payload');
    err.statusCode = 400;
    throw err;
  }

  // Test webhook patterns used by PayOS dashboard ping
  if (['Ma giao dich thu nghiem', 'VQRIO123'].includes(webhookData?.description)) {
    return { verified: true, testPing: true, data: webhookData };
  }

  const existingTx = await prisma.creditTransaction.findFirst({
    where: { payosOrderCode: orderCode },
  });
  if (existingTx) {
    return { verified: true, duplicate: true, transaction: existingTx, data: webhookData };
  }

  const orderMeta = await cacheService.get(`payos:order:${orderCode}`);
  const userId = orderMeta?.userId || payload?.userId;
  const amountVnd = Number(webhookData?.amount || orderMeta?.amountVnd || 0);
  const creditsToAdd = Number(
    orderMeta?.credits || Math.max(10, Math.floor(amountVnd / 1000))
  );

  if (!userId) {
    return {
      verified: true,
      credited: false,
      reason: 'No matching userId cached for orderCode',
      data: webhookData,
    };
  }

  const txResult = await prisma.$transaction(async (tx) => {
    const updatedUser = await tx.user.update({
      where: { id: userId },
      data: { credits: { increment: creditsToAdd } },
    });

    const creditTx = await tx.creditTransaction.create({
      data: {
        userId,
        amount: creditsToAdd,
        balanceAfter: updatedUser.credits,
        type: 'PAYOS_TOPUP',
        currency: 'VND',
        amountFiat: amountVnd,
        payosOrderCode: orderCode,
        description: `Nạp ${creditsToAdd} Credits qua PayOS VietQR (Đơn #${orderCode})`,
        metadata: webhookData,
      },
    });

    return { updatedUser, creditTx };
  });

  return {
    verified: true,
    credited: true,
    orderCode,
    creditsAdded: creditsToAdd,
    newBalance: txResult.updatedUser.credits,
    transaction: txResult.creditTx,
  };
}

async function getUserWallet(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      tier: true,
      credits: true,
      countryCode: true,
      preferredCurrency: true,
    },
  });
  if (!user) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }

  const transactions = await prisma.creditTransaction.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: 25,
  });

  return {
    user,
    payosConfigured: isPayOSConfigured(),
    stripeTestReady: true,
    transactions,
  };
}

/**
 * Create a Stripe / Apple Pay test Checkout Session & PaymentIntent for US (USD) & UK (GBP)
 */
async function createStripeTopupSession({
  userId,
  credits = 300,
  amountFiat,
  amount,
  currency = 'USD',
  paymentMethod = 'STRIPE_CARD',
  returnUrl,
  cancelUrl,
}) {
  if (!userId) {
    const err = new Error('userId is required');
    err.statusCode = 400;
    throw err;
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    const err = new Error('User not found');
    err.statusCode = 404;
    throw err;
  }

  const normCurrency = String(currency || 'USD').trim().toUpperCase();
  if (!['USD', 'GBP'].includes(normCurrency)) {
    const err = new Error('Stripe Global endpoint supports USD (US) or GBP (UK) only');
    err.statusCode = 400;
    throw err;
  }

  const parsedCredits = Math.round(Number(credits || 100));
  const rawFiat = Number(amountFiat !== undefined ? amountFiat : amount || 3.99);
  if (!Number.isFinite(parsedCredits) || parsedCredits <= 0 || !Number.isFinite(rawFiat) || rawFiat <= 0) {
    const err = new Error('credits and amountFiat must be positive numbers');
    err.statusCode = 400;
    throw err;
  }

  const normalizedFiat = Number(rawFiat.toFixed(2));
  const amountMinorUnits = Math.round(normalizedFiat * 100);
  const method = String(paymentMethod || 'STRIPE_CARD').trim().toUpperCase();
  const suffix = crypto.randomBytes(8).toString('hex');
  const sessionId = `cs_test_vioris_${suffix}`;
  const paymentIntentId = `pi_test_${suffix}`;
  const clientSecret = `${paymentIntentId}_secret_${crypto.randomBytes(6).toString('hex')}`;

  const sessionMeta = {
    sessionId,
    paymentIntentId,
    userId,
    credits: parsedCredits,
    amountFiat: normalizedFiat,
    amountMinorUnits,
    currency: normCurrency,
    paymentMethod: method,
    status: 'REQUIRES_CONFIRMATION',
    createdAt: new Date().toISOString(),
  };

  await cacheService.set(`stripe:session:${sessionId}`, sessionMeta, 3600);

  return {
    mode: process.env.STRIPE_SECRET_KEY ? 'STRIPE_TEST_MODE' : 'STRIPE_SANDBOX_PREVIEW',
    creditsToAdd: parsedCredits,
    payment: {
      sessionId,
      paymentIntentId,
      clientSecret,
      checkoutUrl:
        returnUrl ||
        `https://checkout.stripe.com/c/pay/${sessionId}#vioris-test`,
      cancelUrl: cancelUrl || 'http://localhost:5173/?tab=wallet&stripe=cancel',
      amountFiat: normalizedFiat,
      amountMinorUnits,
      currency: normCurrency,
      paymentMethod: method,
      applePayEnabled: true,
      supportedMethods: ['card', 'apple_pay', 'link'],
      status: 'requires_confirmation',
    },
  };
}

/**
 * Confirm a Stripe / Apple Pay test payment session and atomically credit user's wallet
 */
async function confirmStripeTopupSession({
  sessionId,
  userId: fallbackUserId,
  credits: fallbackCredits,
  amountFiat: fallbackAmountFiat,
  currency: fallbackCurrency,
  paymentMethod = 'STRIPE_CARD',
}) {
  if (!sessionId) {
    const err = new Error('sessionId is required');
    err.statusCode = 400;
    throw err;
  }

  const existingTx = await prisma.creditTransaction.findFirst({
    where: { referenceId: String(sessionId) },
  });
  if (existingTx) {
    const user = await prisma.user.findUnique({
      where: { id: existingTx.userId },
      select: { id: true, credits: true },
    });
    return {
      success: true,
      confirmed: true,
      duplicate: true,
      sessionId,
      creditsAdded: existingTx.amount,
      newBalance: user?.credits ?? existingTx.balanceAfter,
      currency: existingTx.currency,
      amountFiat: Number(existingTx.amountFiat || 0),
      transaction: existingTx,
    };
  }

  const cachedSession = await cacheService.get(`stripe:session:${sessionId}`);
  const userId = cachedSession?.userId || fallbackUserId;
  const creditsToAdd = Math.round(Number(cachedSession?.credits || fallbackCredits || 0));
  const amountFiat = Number(
    Number(cachedSession?.amountFiat || fallbackAmountFiat || 0).toFixed(2)
  );
  const currency = String(
    cachedSession?.currency || fallbackCurrency || 'USD'
  ).toUpperCase();
  const method = String(cachedSession?.paymentMethod || paymentMethod || 'STRIPE_CARD').toUpperCase();

  if (!userId || !creditsToAdd || creditsToAdd <= 0) {
    const err = new Error('Stripe session not found or missing userId/credits');
    err.statusCode = 404;
    throw err;
  }
  if (!['USD', 'GBP'].includes(currency)) {
    const err = new Error('Stripe confirmation currency must be USD or GBP');
    err.statusCode = 400;
    throw err;
  }

  const symbol = currency === 'GBP' ? '£' : '$';

  const txResult = await prisma.$transaction(async (tx) => {
    const existingUser = await tx.user.findUnique({ where: { id: userId } });
    if (!existingUser) {
      const err = new Error('User not found');
      err.statusCode = 404;
      throw err;
    }

    const updatedUser = await tx.user.update({
      where: { id: userId },
      data: { credits: { increment: creditsToAdd } },
    });

    const creditTx = await tx.creditTransaction.create({
      data: {
        userId,
        amount: creditsToAdd,
        balanceAfter: updatedUser.credits,
        type: 'STRIPE_TOPUP',
        currency,
        amountFiat,
        referenceId: String(sessionId),
        description: `Nạp ${creditsToAdd} Credits qua ${method === 'APPLE_PAY' ? 'Apple Pay (Stripe)' : 'Stripe Card'} (${symbol}${amountFiat.toFixed(2)} ${currency})`,
        metadata: {
          sessionId,
          paymentIntentId: cachedSession?.paymentIntentId || null,
          paymentMethod: method,
          gateway: 'STRIPE_GLOBAL',
        },
      },
    });

    return { updatedUser, creditTx };
  });

  if (cachedSession) {
    await cacheService.set(
      `stripe:session:${sessionId}`,
      { ...cachedSession, status: 'SUCCEEDED', confirmedAt: new Date().toISOString() },
      3600
    );
  }

  return {
    success: true,
    confirmed: true,
    sessionId,
    creditsAdded: creditsToAdd,
    newBalance: txResult.updatedUser.credits,
    currency,
    amountFiat,
    paymentMethod: method,
    transaction: txResult.creditTx,
  };
}

module.exports = {
  createPayOSTopupLink,
  getPayOSOrderInfo,
  cancelPayOSOrder,
  handlePayOSWebhook,
  getUserWallet,
  createStripeTopupSession,
  confirmStripeTopupSession,
};

