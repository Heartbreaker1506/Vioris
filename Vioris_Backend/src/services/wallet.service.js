const crypto = require('crypto');
const Stripe = require('stripe');
const prisma = require('../config/prisma');
const cacheService = require('../config/redis');
const { getPayOSClient, isPayOSConfigured } = require('../config/payos');
const {
  getStripeClient,
  isStripeConfigured,
  isStripeWebhookConfigured,
} = require('../config/stripe');

const GLOBAL_CREDIT_PACKS = {
  100: { credits: 100, USD: 3.99, GBP: 3.1 },
  300: { credits: 300, USD: 10.99, GBP: 8.5 },
  650: { credits: 650, USD: 20.99, GBP: 16.2 },
};

/**
 * Create a PayOS VietQR payment link to top up Vioris Credits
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

  const orderCode = Number(String(Date.now()).slice(-8));
  const safeDescription = String(description || `VIORIS ${parsedCredits} CR`).slice(0, 25);
  const resolvedReturnUrl =
    returnUrl || process.env.PAYOS_RETURN_URL || 'http://localhost:5173/?tab=wallet&payos=success';
  const resolvedCancelUrl =
    cancelUrl || process.env.PAYOS_CANCEL_URL || 'http://localhost:5173/?tab=wallet&payos=cancel';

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
 */
async function handlePayOSWebhook(payload) {
  const payOS = getPayOSClient();
  let webhookData;

  if (payOS) {
    webhookData = payOS.verifyPaymentWebhookData(payload);
  } else {
    if (String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
      const err = new Error('PayOS webhook verification keys are not configured in production');
      err.statusCode = 503;
      throw err;
    }
    webhookData = payload?.data || payload;
  }

  const orderCode = String(webhookData?.orderCode || '');
  if (!orderCode) {
    const err = new Error('Missing orderCode in PayOS webhook payload');
    err.statusCode = 400;
    throw err;
  }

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

/**
 * Confirm VietQR Paid for an authenticated user order (`POST /api/v1/wallet/payos/confirm`):
 * - Uses live PayOS `getPaymentLinkInfomation(orderCode)` when configured (`status === 'PAID'`)
 * - Allows sandbox preview confirmation when `NODE_ENV !== 'production'` or `ALLOW_PAYOS_SANDBOX_CONFIRM=true`
 * - Enforces ownership & atomic idempotency via `payosOrderCode`
 */
async function confirmPayOSTopup({ userId, orderCode }) {
  if (!userId || !orderCode) {
    const err = new Error('userId and orderCode are required');
    err.statusCode = 400;
    throw err;
  }

  const orderKey = String(orderCode).trim();
  const existingTx = await prisma.creditTransaction.findFirst({
    where: { payosOrderCode: orderKey },
  });
  if (existingTx) {
    if (existingTx.userId !== userId) {
      const err = new Error('Forbidden: this PayOS order belongs to another user');
      err.statusCode = 403;
      throw err;
    }
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { credits: true },
    });
    return {
      success: true,
      verified: true,
      duplicate: true,
      credited: false,
      orderCode: orderKey,
      creditsAdded: 0,
      newBalance: user?.credits ?? existingTx.balanceAfter,
      transaction: existingTx,
    };
  }

  const orderMeta = await cacheService.get(`payos:order:${orderKey}`);
  if (orderMeta?.userId && orderMeta.userId !== userId) {
    const err = new Error('Forbidden: you do not own this PayOS order');
    err.statusCode = 403;
    throw err;
  }

  const payOS = getPayOSClient();
  const allowSandboxConfirm =
    String(process.env.NODE_ENV || '').toLowerCase() !== 'production' ||
    process.env.ALLOW_PAYOS_SANDBOX_CONFIRM === 'true';

  let verifiedMode = 'PAYOS_SANDBOX_CONFIRM';
  let amountVnd = Number(orderMeta?.amountVnd || 0);
  let creditsToAdd = Number(orderMeta?.credits || 0);
  let gatewayMeta = { orderCode: orderKey, mode: 'SANDBOX_CONFIRM' };

  if (payOS) {
    const payosInfo = await payOS.getPaymentLinkInfomation(Number(orderKey));
    const remoteStatus = String(payosInfo?.status || '').toUpperCase();
    if (remoteStatus === 'PAID') {
      verifiedMode = 'PAYOS_LIVE_VERIFIED';
      amountVnd = Number(payosInfo.amountPaid || payosInfo.amount || amountVnd || 0);
      creditsToAdd = Number(
        orderMeta?.credits || Math.max(10, Math.floor(amountVnd / 1000))
      );
      gatewayMeta = payosInfo;
    } else if (!allowSandboxConfirm || !orderMeta) {
      const err = new Error(
        `PayOS order #${orderKey} has not been paid yet (status=${remoteStatus || 'UNKNOWN'})`
      );
      err.statusCode = 409;
      throw err;
    }
  } else {
    if (!allowSandboxConfirm) {
      const err = new Error(
        'PayOS keys are not configured and sandbox confirm is disabled in production'
      );
      err.statusCode = 403;
      throw err;
    }
    if (!orderMeta) {
      const err = new Error(`PayOS order #${orderKey} not found`);
      err.statusCode = 404;
      throw err;
    }
  }

  if (!Number.isFinite(creditsToAdd) || creditsToAdd <= 0) {
    const err = new Error('Invalid credits amount for PayOS order');
    err.statusCode = 400;
    throw err;
  }

  const txResult = await prisma.$transaction(async (tx) => {
    const dupCheck = await tx.creditTransaction.findFirst({
      where: { payosOrderCode: orderKey },
    });
    if (dupCheck) {
      const currentUser = await tx.user.findUnique({
        where: { id: userId },
        select: { credits: true },
      });
      return {
        duplicate: true,
        updatedUser: currentUser,
        creditTx: dupCheck,
      };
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
        type: 'PAYOS_TOPUP',
        currency: 'VND',
        amountFiat: amountVnd,
        payosOrderCode: orderKey,
        description: `Xác nhận PayOS VietQR +${creditsToAdd} Credits (Đơn #${orderKey})`,
        metadata: gatewayMeta,
      },
    });

    return { duplicate: false, updatedUser, creditTx };
  });

  if (orderMeta) {
    await cacheService.set(
      `payos:order:${orderKey}`,
      { ...orderMeta, status: 'PAID' },
      3600
    );
  }

  return {
    success: true,
    verified: true,
    mode: verifiedMode,
    duplicate: txResult.duplicate,
    credited: !txResult.duplicate,
    orderCode: orderKey,
    creditsAdded: txResult.duplicate ? 0 : creditsToAdd,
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
    stripeConfigured: isStripeConfigured(),
    stripeWebhookConfigured: isStripeWebhookConfigured(),
    transactions,
  };
}

/**
 * REAL Stripe Global Checkout (USD / GBP — Card, Apple Pay, Google Pay)
 * POST /api/v1/wallet/global/create-checkout
 */
async function createGlobalStripeCheckout({
  userId,
  credits = 300,
  currency = 'USD',
  successUrl,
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
    const err = new Error('Global checkout currency must be USD (US) or GBP (UK)');
    err.statusCode = 400;
    throw err;
  }

  const packKey = Number(credits);
  const pack = GLOBAL_CREDIT_PACKS[packKey];
  if (!pack) {
    const err = new Error('Invalid credit pack. Supported packs: 100, 300, 650');
    err.statusCode = 400;
    throw err;
  }

  const amountFiat = pack[normCurrency];
  const amountMinorUnits = Math.round(amountFiat * 100);
  const frontendOrigin =
    process.env.FRONTEND_BASE_URL || 'http://localhost:5173';
  const resolvedSuccessUrl =
    successUrl ||
    `${frontendOrigin}/?tab=wallet&stripe=success&session_id={CHECKOUT_SESSION_ID}`;
  const resolvedCancelUrl =
    cancelUrl || `${frontendOrigin}/?tab=wallet&stripe=cancel`;

  const stripe = getStripeClient();
  if (!stripe) {
    const err = new Error(
      'Stripe is not configured. Set STRIPE_SECRET_KEY (sk_test_... or sk_live_...) and STRIPE_WEBHOOK_SECRET in .env.'
    );
    err.statusCode = 503;
    throw err;
  }

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: user.email,
    payment_method_types: ['card'],
    line_items: [
      {
        price_data: {
          currency: normCurrency.toLowerCase(),
          product_data: {
            name: `Vioris ${pack.credits} Credits`,
            description: `Vioris Global Top-Up (${normCurrency}) — Card / Apple Pay / Google Pay`,
          },
          unit_amount: amountMinorUnits,
        },
        quantity: 1,
      },
    ],
    metadata: {
      userId: user.id,
      credits: String(pack.credits),
      currency: normCurrency,
      amountFiat: String(amountFiat),
    },
    success_url: resolvedSuccessUrl,
    cancel_url: resolvedCancelUrl,
  });

  const isLiveKey = String(process.env.STRIPE_SECRET_KEY || '').startsWith('sk_live_');

  return {
    mode: isLiveKey ? 'STRIPE_LIVE' : 'STRIPE_TEST_MODE',
    creditsToAdd: pack.credits,
    payment: {
      sessionId: session.id,
      checkoutUrl: session.url,
      amountFiat,
      amountMinorUnits,
      currency: normCurrency,
      paymentMethods: ['card', 'apple_pay', 'google_pay'],
      status: session.status || 'open',
    },
  };
}

/**
 * REAL Stripe Webhook Handler with cryptographic signature verification + idempotency
 * POST /api/v1/wallet/global/webhook (expects raw Buffer body)
 */
async function handleGlobalStripeWebhook(rawBody, signatureHeader) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    const err = new Error('STRIPE_WEBHOOK_SECRET is not configured');
    err.statusCode = 503;
    throw err;
  }
  if (!signatureHeader) {
    const err = new Error('Missing stripe-signature header');
    err.statusCode = 400;
    throw err;
  }

  const stripe = getStripeClient() || new Stripe('sk_test_webhook_verifier_only');
  let event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signatureHeader, webhookSecret);
  } catch (err) {
    const verifyErr = new Error(`Stripe signature verification failed: ${err.message}`);
    verifyErr.statusCode = 400;
    throw verifyErr;
  }

  if (
    !['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(
      event.type
    )
  ) {
    return {
      received: true,
      ignored: true,
      eventType: event.type,
    };
  }

  const session = event.data?.object;
  if (!session || session.payment_status !== 'paid') {
    return {
      received: true,
      credited: false,
      reason: `Payment status is ${session?.payment_status || 'unknown'}`,
    };
  }

  const sessionId = String(session.id);
  const userId = session.metadata?.userId;
  const creditsToAdd = Math.round(Number(session.metadata?.credits || 0));
  const currency = String(
    session.metadata?.currency || session.currency || 'USD'
  ).toUpperCase();
  const amountFiat = Number(
    session.metadata?.amountFiat || Number(session.amount_total || 0) / 100
  );

  if (!userId || !creditsToAdd || creditsToAdd <= 0) {
    const err = new Error('Webhook session missing userId or credits metadata');
    err.statusCode = 400;
    throw err;
  }

  const symbol = currency === 'GBP' ? '£' : '$';

  // Atomic idempotent credit transaction inside PostgreSQL
  const outcome = await prisma.$transaction(async (tx) => {
    const existingTx = await tx.creditTransaction.findFirst({
      where: { referenceId: sessionId },
    });
    if (existingTx) {
      const currentUser = await tx.user.findUnique({
        where: { id: userId },
        select: { credits: true },
      });
      return {
        duplicate: true,
        credited: false,
        creditsAdded: 0,
        newBalance: currentUser?.credits ?? existingTx.balanceAfter,
        transaction: existingTx,
      };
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
        currency: ['USD', 'GBP', 'VND'].includes(currency) ? currency : 'USD',
        amountFiat,
        referenceId: sessionId,
        description: `Nạp ${creditsToAdd} Credits qua Stripe Checkout (${symbol}${amountFiat.toFixed(2)} ${currency})`,
        metadata: {
          eventId: event.id,
          eventType: event.type,
          sessionId,
          paymentIntentId: session.payment_intent || null,
          gateway: 'STRIPE_GLOBAL',
        },
      },
    });

    return {
      duplicate: false,
      credited: true,
      creditsAdded: creditsToAdd,
      newBalance: updatedUser.credits,
      transaction: creditTx,
    };
  });

  return {
    received: true,
    verified: true,
    eventId: event.id,
    sessionId,
    userId,
    currency,
    amountFiat,
    ...outcome,
  };
}

/**
 * Legacy internal Stripe sandbox helper (restricted to non-production test scripts only)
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
  const normalizedFiat = Number(rawFiat.toFixed(2));
  const amountMinorUnits = Math.round(normalizedFiat * 100);
  const method = String(paymentMethod || 'STRIPE_CARD').trim().toUpperCase();
  const suffix = crypto.randomBytes(8).toString('hex');
  const sessionId = `cs_test_vioris_${suffix}`;
  const paymentIntentId = `pi_test_${suffix}`;
  const clientSecret = `${paymentIntentId}_secret_${crypto.randomBytes(6).toString('hex')}`;

  await cacheService.set(
    `stripe:session:${sessionId}`,
    {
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
    },
    3600
  );

  return {
    mode: 'STRIPE_SANDBOX_PREVIEW',
    creditsToAdd: parsedCredits,
    payment: {
      sessionId,
      paymentIntentId,
      clientSecret,
      checkoutUrl: returnUrl || `https://checkout.stripe.com/c/pay/${sessionId}#vioris-test`,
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

async function confirmStripeTopupSession({
  sessionId,
  userId: fallbackUserId,
  credits: fallbackCredits,
  amountFiat: fallbackAmountFiat,
  currency: fallbackCurrency,
  paymentMethod = 'STRIPE_CARD',
}) {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SANDBOX_CONFIRM !== 'true') {
    const err = new Error('Manual Stripe confirmation disabled in production; use /wallet/global/webhook');
    err.statusCode = 403;
    throw err;
  }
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

  const symbol = currency === 'GBP' ? '£' : '$';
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
        type: 'STRIPE_TOPUP',
        currency,
        amountFiat,
        referenceId: String(sessionId),
        description: `Nạp ${creditsToAdd} Credits qua ${method === 'APPLE_PAY' ? 'Apple Pay (Stripe)' : 'Stripe Card'} (${symbol}${amountFiat.toFixed(2)} ${currency})`,
        metadata: { sessionId, paymentMethod: method, gateway: 'STRIPE_SANDBOX' },
      },
    });

    return { updatedUser, creditTx };
  });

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
  GLOBAL_CREDIT_PACKS,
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
};
