const crypto = require('crypto');
const prisma = require('../config/prisma');
const { normalizeCountryCode, normalizeCurrency } = require('../utils/currency');

const DEMO_PRESETS = {
  BUYER_VN: {
    email: 'member@vioris.io',
    fullName: 'Lan Anh (VN Buyer)',
    tier: 'FREE',
    countryCode: 'VN',
    preferredCurrency: 'VND',
    defaultLat: 10.7992,
    defaultLng: 106.6852,
  },
  SELLER_VN: {
    email: 'vip.hunter@vioris.io',
    fullName: 'Minh Quân (VIP Collector)',
    tier: 'VIP',
    countryCode: 'VN',
    preferredCurrency: 'USD',
    defaultLat: 10.7725,
    defaultLng: 106.698,
  },
  BUYER_US: {
    email: 'nyc.collector@vioris.io',
    fullName: 'Alex Chen (NYC & LA Collector)',
    tier: 'PRO',
    countryCode: 'US',
    preferredCurrency: 'USD',
    defaultLat: 40.748244,
    defaultLng: -73.985107,
  },
  SELLER_UK: {
    email: 'london.trader@vioris.io',
    fullName: 'Hoàng Nam (London Collector)',
    tier: 'PRO',
    countryCode: 'UK',
    preferredCurrency: 'GBP',
    defaultLat: 51.512868,
    defaultLng: -0.127371,
  },
};

function signDemoToken(user) {
  const secret = process.env.DEMO_AUTH_SECRET || 'vioris-demo-secret';
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      tier: user.tier,
      iat: Date.now(),
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');
  return `vioris_demo_${payload}.${sig}`;
}

/**
 * Quick Demo Login:
 * - Looks up by preset (BUYER_VN, SELLER_VN, BUYER_US, SELLER_UK) or email
 * - Auto-creates demo user with 100 test Credits if new
 * - Tops up to minimum 100 Credits if existing user dropped below 100 or resetCredits=true
 */
async function demoLogin(payload = {}) {
  const presetKey = payload.preset ? String(payload.preset).trim().toUpperCase() : null;
  const preset = presetKey ? DEMO_PRESETS[presetKey] : null;

  const email = String(
    payload.email || preset?.email || `demo.${Date.now()}@vioris.io`
  )
    .trim()
    .toLowerCase();

  const countryCode = normalizeCountryCode(
    payload.countryCode || preset?.countryCode || 'VN'
  );
  const preferredCurrency = normalizeCurrency(
    payload.preferredCurrency || preset?.preferredCurrency || 'USD'
  );
  const fullName = String(
    payload.fullName || preset?.fullName || `Demo Collector (${email.split('@')[0]})`
  ).trim();

  const MINIMUM_DEMO_CREDITS = 100;
  const shouldForceReset = Boolean(payload.resetCredits);

  const result = await prisma.$transaction(async (tx) => {
    let user = await tx.user.findUnique({ where: { email } });
    let isNewUser = false;
    let grantedCredits = 0;

    if (!user) {
      isNewUser = true;
      grantedCredits = MINIMUM_DEMO_CREDITS;
      user = await tx.user.create({
        data: {
          email,
          fullName,
          tier: preset?.tier || 'VIP',
          credits: MINIMUM_DEMO_CREDITS,
          countryCode,
          preferredCurrency,
          defaultLat: preset?.defaultLat ?? 10.7769,
          defaultLng: preset?.defaultLng ?? 106.7009,
          isActive: true,
        },
      });

      await tx.creditTransaction.create({
        data: {
          userId: user.id,
          amount: MINIMUM_DEMO_CREDITS,
          balanceAfter: MINIMUM_DEMO_CREDITS,
          type: 'BONUS',
          currency: 'USD',
          description: `Tặng ${MINIMUM_DEMO_CREDITS} Credits khởi tạo tài khoản Demo (${email})`,
        },
      });
    } else if (shouldForceReset || user.credits < MINIMUM_DEMO_CREDITS) {
      grantedCredits = MINIMUM_DEMO_CREDITS - user.credits;
      if (grantedCredits > 0) {
        user = await tx.user.update({
          where: { id: user.id },
          data: { credits: MINIMUM_DEMO_CREDITS },
        });
        await tx.creditTransaction.create({
          data: {
            userId: user.id,
            amount: grantedCredits,
            balanceAfter: MINIMUM_DEMO_CREDITS,
            type: 'BONUS',
            currency: 'USD',
            description: `Bổ sung ${grantedCredits} Credits test cho tài khoản Demo (${email})`,
          },
        });
      }
    }

    return { user, isNewUser, grantedCredits };
  });

  const demoToken = signDemoToken(result.user);

  return {
    success: true,
    isNewUser: result.isNewUser,
    grantedCredits: result.grantedCredits,
    demoToken,
    user: {
      id: result.user.id,
      email: result.user.email,
      fullName: result.user.fullName,
      tier: result.user.tier,
      credits: result.user.credits,
      countryCode: result.user.countryCode,
      preferredCurrency: result.user.preferredCurrency,
      defaultLat: result.user.defaultLat,
      defaultLng: result.user.defaultLng,
    },
    presetsAvailable: Object.keys(DEMO_PRESETS),
  };
}

async function listDemoUsers() {
  const users = await prisma.user.findMany({
    where: { isActive: true },
    select: {
      id: true,
      email: true,
      fullName: true,
      tier: true,
      credits: true,
      countryCode: true,
      preferredCurrency: true,
      defaultLat: true,
      defaultLng: true,
    },
    orderBy: { createdAt: 'asc' },
  });

  return {
    users,
    presets: Object.keys(DEMO_PRESETS),
  };
}

async function topupDemoCredits({ userId, amount = 100 }) {
  if (!userId) {
    const err = new Error('userId is required');
    err.statusCode = 400;
    throw err;
  }

  const parsedAmount = Math.max(10, Math.min(5000, Math.round(Number(amount || 100))));

  const txResult = await prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { id: userId } });
    if (!existing) {
      const err = new Error('User not found');
      err.statusCode = 404;
      throw err;
    }

    const updated = await tx.user.update({
      where: { id: userId },
      data: { credits: { increment: parsedAmount } },
    });

    const creditTx = await tx.creditTransaction.create({
      data: {
        userId,
        amount: parsedAmount,
        balanceAfter: updated.credits,
        type: 'BONUS',
        currency: 'USD',
        description: `Nạp nhanh +${parsedAmount} Credits test QA`,
      },
    });

    return { updated, creditTx };
  });

  return {
    success: true,
    userId,
    addedCredits: parsedAmount,
    newBalance: txResult.updated.credits,
    transaction: txResult.creditTx,
  };
}

module.exports = {
  DEMO_PRESETS,
  demoLogin,
  listDemoUsers,
  topupDemoCredits,
};
