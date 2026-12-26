require('dotenv').config();
const assert = require('assert');
const app = require('../src/server');
const prisma = require('../src/config/prisma');
const { shutdownPopmartTLS } = require('../src/services/popmartScraper.service');

async function runBugfixRound2Tests() {
  console.log('==============================================================');
  console.log('🛠️ VIORIS BUGFIXES VERIFICATION: FAIR-MEET GEO GUARD +');
  console.log('   CAPTURED CART (-20 CR) + PAYOS CONFIRM + PING');
  console.log('==============================================================\n');

  const prevAllowSandbox = process.env.ALLOW_PAYOS_SANDBOX_CONFIRM;
  const prevNodeEnv = process.env.NODE_ENV;
  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const suffix = Date.now();
  let buyerId = null;
  let sellerHcmId = null;
  let buyerOtherId = null;
  let queueId = null;
  let listingId = null;
  let createdBookingId = null;

  try {
    // 1. Lightweight /api/v1/ping
    const pingRes = await fetch(`${baseUrl}/api/v1/ping`);
    const pingData = await pingRes.json();
    assert.strictEqual(pingRes.status, 200);
    assert.strictEqual(pingData.ok, true);
    console.log(`1️⃣ Keep-warm Ping: GET /api/v1/ping -> 200 OK (uptimeSec=${pingData.uptimeSec})`);

    // 2. Fair-Meet Geo/Region Guard: reject cross-city (TP.HCM <-> Ha Noi) & cross-country (TP.HCM <-> London)
    const crossCityRes = await fetch(`${baseUrl}/api/v1/fair-meet/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        participants: [
          { id: 'buyer_hcm', name: 'Buyer TP.HCM', latitude: 10.7992, longitude: 106.6852 },
          { id: 'seller_hn', name: 'Seller Ha Noi', latitude: 21.0285, longitude: 105.8542 },
        ],
      }),
    });
    const crossCityData = await crossCityRes.json();
    assert.strictEqual(crossCityRes.status, 422, `Expected 422 for TP.HCM vs Ha Noi, got ${crossCityRes.status}`);
    assert.strictEqual(crossCityData.code, 'FAIRMEET_OUT_OF_REGION');

    const crossCountryRes = await fetch(`${baseUrl}/api/v1/fair-meet/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        participants: [
          { id: 'buyer_hcm', name: 'Buyer TP.HCM', latitude: 10.7992, longitude: 106.6852 },
          { id: 'seller_uk', name: 'Seller London', latitude: 51.5128, longitude: -0.1274 },
        ],
      }),
    });
    const crossCountryData = await crossCountryRes.json();
    assert.strictEqual(crossCountryRes.status, 422, `Expected 422 for TP.HCM vs London, got ${crossCountryRes.status}`);
    assert.strictEqual(crossCountryData.code, 'FAIRMEET_OUT_OF_REGION');
    console.log('2️⃣ Fair-Meet Region Guard: blocked TP.HCM<->Ha Noi & TP.HCM<->London cleanly (422 FAIRMEET_OUT_OF_REGION)');

    // 3. Fair-Meet Book Meetup with wrong Hanoi venueId while BOTH Buyer & Seller are in TP.HCM
    const hanoiVenue = await prisma.partnerVenue.findFirst({
      where: { isActive: true, countryCode: 'VN', latitude: { gt: 20 } },
    });
    assert.ok(hanoiVenue, 'Expected at least 1 Hanoi venue in seeded DB for override verification');

    const [regBuyerRes, regSellerRes, regOtherRes] = await Promise.all([
      fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: `bugfix.buyer.${suffix}@vioris.io`,
          password: 'BugfixPass#2026',
          fullName: 'Bugfix Buyer HCM',
          countryCode: 'VN',
          preferredCurrency: 'VND',
        }),
      }),
      fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: `bugfix.seller.${suffix}@vioris.io`,
          password: 'BugfixPass#2026',
          fullName: 'Bugfix Seller HCM',
          countryCode: 'VN',
          preferredCurrency: 'VND',
        }),
      }),
      fetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: `bugfix.other.${suffix}@vioris.io`,
          password: 'BugfixPass#2026',
          fullName: 'Other User',
          countryCode: 'VN',
          preferredCurrency: 'VND',
        }),
      }),
    ]);

    const regBuyer = await regBuyerRes.json();
    const regSeller = await regSellerRes.json();
    const regOther = await regOtherRes.json();
    buyerId = regBuyer.user.id;
    sellerHcmId = regSeller.user.id;
    buyerOtherId = regOther.user.id;
    const buyerToken = regBuyer.accessToken;
    const otherToken = regOther.accessToken;

    await Promise.all([
      prisma.user.update({ where: { id: buyerId }, data: { credits: 100 } }),
      prisma.user.update({ where: { id: sellerHcmId }, data: { credits: 100 } }),
    ]);

    const createdListing = await prisma.tradeListing.create({
      data: {
        sellerId: sellerHcmId,
        title: '[Test] Labubu Macaron HCM Meetup Override',
        listingType: 'SELL',
        condition: 'SEALED',
        basePriceUsd: 25,
        originalAmount: 650000,
        currency: 'VND',
        countryCode: 'VN',
        meetupLat: 10.7725,
        meetupLng: 106.6980,
        status: 'ACTIVE',
      },
    });
    listingId = createdListing.id;

    // Even if client mistakenly passes a Hanoi venueId (1,539km away), backend MUST choose TP.HCM cafe instead!
    const bookRes = await fetch(`${baseUrl}/api/v1/fair-meet/book-meetup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${buyerToken}`,
      },
      body: JSON.stringify({
        listingId,
        venueId: hanoiVenue.id,
        buyerLocation: { lat: 10.7992, lng: 106.6852 },
        sellerLocation: { lat: 10.7725, lng: 106.6980 },
      }),
    });
    const bookData = await bookRes.json();
    assert.strictEqual(bookRes.status, 201, `Book meetup failed: ${JSON.stringify(bookData)}`);
    createdBookingId = bookData.booking?.id;
    assert.ok(bookData.bestCafe.latitude < 12, `Expected TP.HCM cafe lat < 12, got ${bookData.bestCafe.latitude} (${bookData.bestCafe.name})`);
    assert.ok(bookData.travelEstimates.every((t) => t.distanceKm < 30), 'Expected realistic local distances < 30 km');
    console.log(
      `3️⃣ Fair-Meet Wrong-City Venue Override: rejected HN "${hanoiVenue.name}", picked TP.HCM "${bookData.bestCafe.name}" (${bookData.travelEstimates[0].distanceKm} km)`
    );

    // Confirm meetup releases +30 CR cleanly (100 - 30 -> 70 -> confirm -> 100)
    const confirmBookRes = await fetch(
      `${baseUrl}/api/v1/fair-meet/bookings/${createdBookingId}/confirm`,
      { method: 'POST', headers: { Authorization: `Bearer ${buyerToken}` } }
    );
    const confirmBookData = await confirmBookRes.json();
    assert.strictEqual(confirmBookRes.status, 200);
    assert.strictEqual(confirmBookData.buyerBalance, 100);
    assert.strictEqual(confirmBookData.sellerBalance, 100);

    // 4. Pay Captured Cart (-20 CR) real DB deduction + idempotency + 402 check
    const unauthCartRes = await fetch(`${baseUrl}/api/v1/queues/captured-cart/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ creditCost: 20 }),
    });
    assert.strictEqual(unauthCartRes.status, 401);

    const target = await prisma.scarcityTarget.findFirst();
    const joinRes = await fetch(`${baseUrl}/api/v1/queues/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${buyerToken}`,
      },
      body: JSON.stringify({ targetId: target.id, creditsStaked: 30 }),
    });
    const joinData = await joinRes.json();
    assert.strictEqual(joinRes.status, 201);
    queueId = joinData.queue.id; // balance now 70 CR

    const payCartRes = await fetch(`${baseUrl}/api/v1/queues/captured-cart/pay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${buyerToken}`,
      },
      body: JSON.stringify({ queueId, creditCost: 20 }),
    });
    const payCartData = await payCartRes.json();
    assert.strictEqual(payCartRes.status, 200);
    assert.strictEqual(payCartData.deductedCredits, 20);
    assert.strictEqual(payCartData.newBalance, 50);
    assert.strictEqual(payCartData.queue?.status, 'MATCHED');

    // Replay must NOT double charge
    const replayCartRes = await fetch(`${baseUrl}/api/v1/queues/captured-cart/pay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${buyerToken}`,
      },
      body: JSON.stringify({ queueId, creditCost: 20 }),
    });
    const replayCartData = await replayCartRes.json();
    assert.strictEqual(replayCartRes.status, 200);
    assert.strictEqual(replayCartData.alreadyPaid, true);
    assert.strictEqual(replayCartData.newBalance, 50);

    // Insufficient credits check (402)
    const poorRes = await fetch(`${baseUrl}/api/v1/queues/captured-cart/pay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${buyerToken}`,
      },
      body: JSON.stringify({ creditCost: 500 }),
    });
    assert.strictEqual(poorRes.status, 402);
    console.log(
      `4️⃣ Pay Captured Cart (-20 CR): 70 CR -> ${payCartData.newBalance} CR (MATCHED), replay idempotent=${replayCartData.alreadyPaid}, insufficient->402`
    );

    // 5. PayOS Confirm VietQR Paid API + ownership + idempotency + prod guard
    const unauthPayosConfirm = await fetch(`${baseUrl}/api/v1/wallet/payos/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderCode: '123456' }),
    });
    assert.strictEqual(unauthPayosConfirm.status, 401);

    const createOrderRes = await fetch(`${baseUrl}/api/v1/wallet/payos/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${buyerToken}`,
      },
      body: JSON.stringify({ amountVnd: 100000, credits: 100, description: 'VIORIS 100 CR' }),
    });
    const createOrderData = await createOrderRes.json();
    assert.strictEqual(createOrderRes.status, 200);
    const orderCode = createOrderData.payment.orderCode;

    // Cross-user confirm blocked (403)
    const hijackConfirmRes = await fetch(`${baseUrl}/api/v1/wallet/payos/confirm`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${otherToken}`,
      },
      body: JSON.stringify({ orderCode }),
    });
    assert.strictEqual(hijackConfirmRes.status, 403);

    // Production without ALLOW_PAYOS_SANDBOX_CONFIRM & without keys -> 403
    process.env.NODE_ENV = 'production';
    process.env.ALLOW_PAYOS_SANDBOX_CONFIRM = 'false';
    const prodBlockedRes = await fetch(`${baseUrl}/api/v1/wallet/payos/confirm`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${buyerToken}`,
      },
      body: JSON.stringify({ orderCode }),
    });
    assert.strictEqual(prodBlockedRes.status, 403);

    // Production with ALLOW_PAYOS_SANDBOX_CONFIRM=true -> +100 CR to DB
    process.env.ALLOW_PAYOS_SANDBOX_CONFIRM = 'true';
    const confirmPayosRes = await fetch(`${baseUrl}/api/v1/wallet/payos/confirm`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${buyerToken}`,
      },
      body: JSON.stringify({ orderCode }),
    });
    const confirmPayosData = await confirmPayosRes.json();
    assert.strictEqual(confirmPayosRes.status, 200);
    assert.strictEqual(confirmPayosData.credited, true);
    assert.strictEqual(confirmPayosData.newBalance, 150);

    // Replay confirm -> duplicate: true, balance remains 150
    const replayPayosRes = await fetch(`${baseUrl}/api/v1/wallet/payos/confirm`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${buyerToken}`,
      },
      body: JSON.stringify({ orderCode }),
    });
    const replayPayosData = await replayPayosRes.json();
    assert.strictEqual(replayPayosRes.status, 200);
    assert.strictEqual(replayPayosData.duplicate, true);
    assert.strictEqual(replayPayosData.newBalance, 150);
    console.log(
      `5️⃣ PayOS Confirm VietQR Paid: order=#${orderCode} | 50 -> ${confirmPayosData.newBalance} CR | hijack->403 | replay duplicate=${replayPayosData.duplicate}`
    );

    console.log('\n🎉 KẾT QUẢ: TOÀN BỘ SỬA LỖI ĐỢT 2 (FAIR-MEET GEO-GUARD + CART PAY -20 CR + PAYOS CONFIRM + PING) PASS 100%!');
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;

    if (prevAllowSandbox === undefined) delete process.env.ALLOW_PAYOS_SANDBOX_CONFIRM;
    else process.env.ALLOW_PAYOS_SANDBOX_CONFIRM = prevAllowSandbox;

    if (listingId) await prisma.tradeListing.delete({ where: { id: listingId } }).catch(() => {});
    if (buyerId) await prisma.user.delete({ where: { id: buyerId } }).catch(() => {});
    if (sellerHcmId) await prisma.user.delete({ where: { id: sellerHcmId } }).catch(() => {});
    if (buyerOtherId) await prisma.user.delete({ where: { id: buyerOtherId } }).catch(() => {});

    server.close();
    await shutdownPopmartTLS();
    await prisma.$disconnect();
  }
}

runBugfixRound2Tests().catch((err) => {
  console.error('❌ Bugfixes Round 2 Tests Failed:', err);
  process.exit(1);
});
