require('dotenv').config();
const Stripe = require('stripe');
const app = require('../src/server');
const prisma = require('../src/config/prisma');
const { shutdownPopmartTLS } = require('../src/services/popmartScraper.service');

async function runProductionFeatureTests() {
  console.log('==============================================================');
  console.log('🛡️💳🛰️ VIORIS PRODUCTION SUITE: JWT + STRIPE WEBHOOK + CORS + MONITOR');
  console.log('==============================================================\n');

  const prevWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const testWebhookSecret = 'whsec_test_vioris_production_suite_123456';
  process.env.STRIPE_WEBHOOK_SECRET = testWebhookSecret;

  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const suffix = Date.now();
  const emailA = `prod.usera.${suffix}@vioris.io`;
  const emailB = `prod.userb.${suffix}@vioris.io`;
  let userAId = null;
  let userBId = null;
  let queueAId = null;

  try {
    // 1. CORS Preflight for GitHub Pages (https://heartbreaker1506.github.io)
    const corsRes = await fetch(`${baseUrl}/api/v1/health`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://heartbreaker1506.github.io',
        'Access-Control-Request-Method': 'POST',
      },
    });
    const allowOrigin = corsRes.headers.get('access-control-allow-origin');
    console.log(`1️⃣ CORS GitHub Pages: status=${corsRes.status}, Allow-Origin=${allowOrigin}`);
    if (allowOrigin !== 'https://heartbreaker1506.github.io') {
      throw new Error(`Expected CORS for https://heartbreaker1506.github.io, got ${allowOrigin}`);
    }

    // 2. Real JWT Registration & Login + Unauthenticated 401 Check
    const unauthWallet = await fetch(`${baseUrl}/api/v1/wallet/me`);
    if (unauthWallet.status !== 401) {
      throw new Error(`Expected 401 on unauthenticated /wallet/me, got ${unauthWallet.status}`);
    }

    const regARes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: emailA,
        password: 'ViorisUserA#2026',
        fullName: 'Prod Tester A',
        countryCode: 'US',
        preferredCurrency: 'USD',
      }),
    });
    const regAData = await regARes.json();
    userAId = regAData.user?.id;
    const tokenA = regAData.accessToken;
    if (regARes.status !== 201 || !tokenA || regAData.user?.credits !== 0) {
      throw new Error(`Register A failed: ${JSON.stringify(regAData)}`);
    }

    const badLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailA, password: 'WrongPassword!' }),
    });
    if (badLoginRes.status !== 401) {
      throw new Error(`Expected 401 on wrong password, got ${badLoginRes.status}`);
    }

    const loginARes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: emailA, password: 'ViorisUserA#2026' }),
    });
    const loginAData = await loginARes.json();
    if (!loginARes.ok || !loginAData.accessToken) {
      throw new Error(`Login A failed: ${JSON.stringify(loginAData)}`);
    }

    const regBRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: emailB,
        password: 'ViorisUserB#2026',
        fullName: 'Prod Tester B',
        countryCode: 'UK',
        preferredCurrency: 'GBP',
      }),
    });
    const regBData = await regBRes.json();
    userBId = regBData.user?.id;
    const tokenB = regBData.accessToken;

    console.log(`2️⃣ Real JWT Auth: UserA=${userAId} (0 CR), UserB=${userBId} (0 CR), 401 guards verified`);

    // 3. Cross-user isolation check (User B cannot access User A's wallet)
    const crossWalletRes = await fetch(`${baseUrl}/api/v1/wallet/${userAId}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    if (crossWalletRes.status !== 403) {
      throw new Error(`Expected 403 cross-user wallet access, got ${crossWalletRes.status}`);
    }

    // 4. Real Stripe Webhook HMAC Signature Verification + Idempotency (no fake top-up)
    const testSessionId = `cs_test_webhook_${suffix}`;
    const eventPayload = JSON.stringify({
      id: `evt_test_${suffix}`,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: testSessionId,
          object: 'checkout.session',
          payment_status: 'paid',
          payment_intent: `pi_test_${suffix}`,
          amount_total: 1099,
          currency: 'usd',
          metadata: {
            userId: userAId,
            credits: '300',
            currency: 'USD',
            amountFiat: '10.99',
          },
        },
      },
    });

    // Reject forged signature
    const badWebhookRes = await fetch(`${baseUrl}/api/v1/wallet/global/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': 't=123,v1=forged_invalid_sig',
      },
      body: eventPayload,
    });
    if (badWebhookRes.status !== 400) {
      throw new Error(`Expected 400 on forged Stripe webhook signature, got ${badWebhookRes.status}`);
    }

    // Valid signed Stripe webhook -> credits +300 CR to User A
    const stripeHelper = new Stripe('sk_test_dummy_for_signature_generation');
    const validSig = stripeHelper.webhooks.generateTestHeaderString({
      payload: eventPayload,
      secret: testWebhookSecret,
    });

    const okWebhookRes = await fetch(`${baseUrl}/api/v1/wallet/global/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': validSig,
      },
      body: eventPayload,
    });
    const okWebhookData = await okWebhookRes.json();
    if (!okWebhookRes.ok || !okWebhookData.credited || okWebhookData.newBalance !== 300) {
      throw new Error(`Stripe webhook credit failed: ${JSON.stringify(okWebhookData)}`);
    }

    // Replay same webhook -> must be idempotent (duplicate: true, balance still 300)
    const replayRes = await fetch(`${baseUrl}/api/v1/wallet/global/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': validSig,
      },
      body: eventPayload,
    });
    const replayData = await replayRes.json();
    if (!replayRes.ok || !replayData.duplicate || replayData.newBalance !== 300) {
      throw new Error(`Stripe webhook idempotency failed: ${JSON.stringify(replayData)}`);
    }
    console.log(`3️⃣ Stripe Webhook (HMAC + Idempotent): 0 CR -> ${okWebhookData.newBalance} CR ($10.99 USD), replay duplicate=${replayData.duplicate}`);

    // 5. User A joins SmartQueue (30 CR) & User B gets 403 trying to cancel User A's slot
    const target = await prisma.scarcityTarget.findFirst();
    const joinRes = await fetch(`${baseUrl}/api/v1/queues/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ targetId: target.id, creditsStaked: 30 }),
    });
    const joinData = await joinRes.json();
    queueAId = joinData.queue?.id;
    if (joinRes.status !== 201 || joinData.remainingCredits !== 270) {
      throw new Error(`User A SmartQueue join failed: ${JSON.stringify(joinData)}`);
    }

    const hijackRes = await fetch(`${baseUrl}/api/v1/queues/${queueAId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    if (hijackRes.status !== 403) {
      throw new Error(`Expected 403 when User B tries to cancel User A queue, got ${hijackRes.status}`);
    }
    console.log(`4️⃣ Per-user Isolation: User A staked 30 CR (270 CR left); User B cancel attempt blocked (403)`);

    // 6. Auto-Monitor Background Worker cycle trigger (JWT protected)
    const unauthMonRes = await fetch(`${baseUrl}/api/v1/monitor/trigger`, { method: 'POST' });
    if (unauthMonRes.status !== 401) {
      throw new Error(`Expected 401 on unauthenticated /monitor/trigger, got ${unauthMonRes.status}`);
    }

    const monRes = await fetch(`${baseUrl}/api/v1/monitor/trigger`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const monData = await monRes.json();
    if (!monRes.ok || !monData.success || !monData.worker?.cycleCount) {
      throw new Error(`Auto-monitor trigger failed: ${JSON.stringify(monData)}`);
    }
    console.log(
      `5️⃣ Auto-Monitor Worker: cycle=#${monData.worker.cycleCount} | watchlist=${monData.summary?.watchlistTotalTargets} targets | popmartChecks=${monData.summary?.popmartChecked?.length} | concertChecks=${monData.summary?.concertsChecked?.length}`
    );

    console.log('\n🎉 KẾT QUẢ: Real JWT Auth, User Isolation, Stripe Webhook HMAC + Idempotency, GitHub Pages CORS & Auto-Monitor PASS 100%!');
  } finally {
    if (prevWebhookSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevWebhookSecret;

    if (userAId) await prisma.user.delete({ where: { id: userAId } }).catch(() => {});
    if (userBId) await prisma.user.delete({ where: { id: userBId } }).catch(() => {});
    server.close();
    await shutdownPopmartTLS();
    await prisma.$disconnect();
  }
}

runProductionFeatureTests().catch((err) => {
  console.error('❌ Production Feature Tests Failed:', err);
  process.exit(1);
});
