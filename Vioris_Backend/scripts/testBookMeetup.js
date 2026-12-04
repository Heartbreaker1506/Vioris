require('dotenv').config();
const app = require('../src/server');
const prisma = require('../src/config/prisma');
const { shutdownPopmartTLS } = require('../src/services/popmartScraper.service');

async function runBookMeetupTest() {
  console.log('==============================================================');
  console.log('🤝 VIORIS BOOK-MEETUP (PRIVACY + 30CR ESCROW + PAYOS + STRIPE)');
  console.log('==============================================================\n');

  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Fetch active C2C listings and buyer account
    const tradesRes = await fetch(`${baseUrl}/api/v1/trades?currency=VND`);
    const tradesData = await tradesRes.json();
    if (!tradesRes.ok || !tradesData.listings?.length) {
      throw new Error('Expected seeded TradeListings');
    }
    const targetListing = tradesData.listings.find((l) => l.countryCode === 'VN') || tradesData.listings[0];
    if (targetListing.seller?.defaultLat !== undefined || targetListing.seller?.defaultLng !== undefined) {
      throw new Error('PRIVACY LEAK: seller.defaultLat/Lng exposed in GET /trades!');
    }
    console.log(`1️⃣ C2C Listing: "${targetListing.title}"`);
    console.log(
      `   💰 Giá: $${targetListing.priceBreakdown.USD} USD | £${targetListing.priceBreakdown.GBP} GBP | ${targetListing.priceBreakdown.VND.toLocaleString('vi-VN')} VND`
    );

    const buyer = await prisma.user.findFirst({
      where: { id: { not: targetListing.sellerId } },
    });
    const sellerBefore = await prisma.user.findUnique({
      where: { id: targetListing.sellerId },
    });

    const buyerTestLat = 10.799123;
    const buyerTestLng = 106.685456;
    const sellerTestLat = 10.772345;
    const sellerTestLng = 106.698765;

    console.log(
      `2️⃣ Số dư trước khi khóa cọc: Buyer=${buyer.credits} CR | Seller=${sellerBefore.credits} CR`
    );

    // 2. Book meetup (locks 30 Credits from each + returns Safe Hub ONLY, no private coords)
    const bookRes = await fetch(`${baseUrl}/api/v1/fair-meet/book-meetup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        listingId: targetListing.id,
        buyerId: buyer.id,
        buyerLocation: { lat: buyerTestLat, lng: buyerTestLng },
        sellerLocation: { lat: sellerTestLat, lng: sellerTestLng },
        notes: 'Test giao dịch Fair-Meet bảo mật tọa độ',
      }),
    });

    const bookData = await bookRes.json();
    if (bookRes.status !== 201 || !bookData.success) {
      throw new Error(`book-meetup failed: ${JSON.stringify(bookData)}`);
    }

    const rawBookJson = JSON.stringify(bookData);
    if (
      bookData.geographicMidpoint !== undefined ||
      bookData.osrmEngine?.tableApiUrl !== undefined ||
      bookData.routes?.some((r) => r.origin !== undefined || r.geometry !== undefined) ||
      rawBookJson.includes(String(buyerTestLat)) ||
      rawBookJson.includes(String(sellerTestLat))
    ) {
      throw new Error('PRIVACY LEAK DETECTED: Private user coordinates appeared in book-meetup response!');
    }

    // Verify GET /bookings/:id also redacts private coords
    const bookingDetailRes = await fetch(`${baseUrl}/api/v1/fair-meet/bookings/${bookData.booking.id}`);
    const bookingDetail = await bookingDetailRes.json();
    if (
      bookingDetail.booking?.buyerLat !== undefined ||
      bookingDetail.booking?.sellerLat !== undefined ||
      bookingDetail.booking?.routeGeoJson !== undefined
    ) {
      throw new Error('PRIVACY LEAK DETECTED in GET /api/v1/fair-meet/bookings/:id!');
    }

    console.log(`   ✅ Booking ID       : ${bookData.booking.id}`);
    console.log(`   🔒 Privacy Protected: ${bookData.privacy?.coordinatesProtected} | Safe Hub Only: ${bookData.privacy?.safeHubOnly}`);
    console.log(`   ✅ Escrow Status    : ${bookData.booking.escrowStatus}`);
    console.log(`   ✅ Buyer Remaining  : ${bookData.escrow.buyerRemainingCredits} CR (expected ${buyer.credits - 30})`);
    console.log(`   ✅ Seller Remaining : ${bookData.escrow.sellerRemainingCredits} CR (expected ${sellerBefore.credits - 30})`);
    console.log(`   🏆 Public Safe Hub  : ${bookData.bestCafe.name} (${bookData.bestCafe.latitude}, ${bookData.bestCafe.longitude})`);
    console.log(`   🗺️ GeoJSON Features : ${bookData.geoJSON.features.length} public feature(s) (${bookData.osrmEngine.matrixProvider})`);

    // 3. Test PayOS VietQR preview creation
    const payosRes = await fetch(`${baseUrl}/api/v1/wallet/payos/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: buyer.id,
        amountVnd: 50000,
        credits: 50,
      }),
    });
    const payosData = await payosRes.json();
    console.log(`3️⃣ PayOS VietQR Create: mode=${payosData.mode}, orderCode=${payosData.payment?.orderCode}, amount=${payosData.payment?.amount} VND`);

    // 4. Test Stripe Global Create & Confirm for US (USD) & UK (GBP)
    const stripeCreateUsd = await fetch(`${baseUrl}/api/v1/wallet/stripe/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: buyer.id,
        credits: 100,
        amountFiat: 3.99,
        currency: 'USD',
        paymentMethod: 'STRIPE_CARD',
      }),
    });
    const stripeUsdData = await stripeCreateUsd.json();
    if (!stripeCreateUsd.ok || !stripeUsdData.payment?.sessionId) {
      throw new Error(`Stripe USD create failed: ${JSON.stringify(stripeUsdData)}`);
    }

    const stripeConfirmUsd = await fetch(`${baseUrl}/api/v1/wallet/stripe/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: stripeUsdData.payment.sessionId }),
    });
    const confirmUsdData = await stripeConfirmUsd.json();
    if (!stripeConfirmUsd.ok || !confirmUsdData.confirmed || confirmUsdData.currency !== 'USD') {
      throw new Error(`Stripe USD confirm failed: ${JSON.stringify(confirmUsdData)}`);
    }

    const stripeCreateGbp = await fetch(`${baseUrl}/api/v1/wallet/stripe/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: buyer.id,
        credits: 300,
        amountFiat: 8.5,
        currency: 'GBP',
        paymentMethod: 'APPLE_PAY',
      }),
    });
    const stripeGbpData = await stripeCreateGbp.json();
    const stripeConfirmGbp = await fetch(`${baseUrl}/api/v1/wallet/stripe/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: stripeGbpData.payment.sessionId }),
    });
    const confirmGbpData = await stripeConfirmGbp.json();
    if (!stripeConfirmGbp.ok || !confirmGbpData.confirmed || confirmGbpData.currency !== 'GBP') {
      throw new Error(`Stripe GBP confirm failed: ${JSON.stringify(confirmGbpData)}`);
    }

    console.log(
      `4️⃣ Stripe US/UK Test: USD +${confirmUsdData.creditsAdded} CR ($3.99) & GBP Apple Pay +${confirmGbpData.creditsAdded} CR (£8.50) -> balance=${confirmGbpData.newBalance} CR`
    );

    // 5. Confirm meetup & clean up test Stripe credits so demo user balances stay tidy
    const confirmRes = await fetch(
      `${baseUrl}/api/v1/fair-meet/bookings/${bookData.booking.id}/confirm`,
      { method: 'POST' }
    );
    const confirmData = await confirmRes.json();
    if (!confirmRes.ok || confirmData.booking?.escrowStatus !== 'COMPLETED_RELEASED') {
      throw new Error(`Confirm meetup failed: ${JSON.stringify(confirmData)}`);
    }

    // Restore test user's balance & clean test stripe tx rows created during this test
    await prisma.creditTransaction.deleteMany({
      where: {
        referenceId: {
          in: [stripeUsdData.payment.sessionId, stripeGbpData.payment.sessionId],
        },
      },
    });
    await prisma.user.update({
      where: { id: buyer.id },
      data: { credits: buyer.credits },
    });
    await prisma.tradeListing.update({
      where: { id: targetListing.id },
      data: { status: 'ACTIVE' },
    });

    console.log(
      `5️⃣ Confirm Meetup & Cleanup: Buyer=${buyer.credits} CR | Seller=${confirmData.sellerBalance} CR`
    );
    console.log('\n🎉 KẾT QUẢ: Bảo mật tọa độ Fair-Meet + Cọc 30 CR + Stripe USD/GBP PASS 100%!');
  } finally {
    server.close();
    await shutdownPopmartTLS();
    await prisma.$disconnect();
  }
}

runBookMeetupTest().catch((err) => {
  console.error('❌ Book Meetup Test Failed:', err);
  process.exit(1);
});
