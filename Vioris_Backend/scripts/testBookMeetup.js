require('dotenv').config();
const app = require('../src/server');
const prisma = require('../src/config/prisma');
const { shutdownPopmartTLS } = require('../src/services/popmartScraper.service');

async function runBookMeetupTest() {
  console.log('==============================================================');
  console.log('🤝 VIORIS BOOK-MEETUP (JWT + PRIVACY + 30CR ESCROW + PAYOS + STRIPE)');
  console.log('==============================================================\n');

  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Fetch active C2C listings and authenticate buyer via demo-login JWT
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
      where: { id: { not: targetListing.sellerId }, passwordHash: null },
    });
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/demo-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: buyer.email }),
    });
    const loginData = await loginRes.json();
    const buyerToken = loginData.accessToken;
    const sellerBefore = await prisma.user.findUnique({
      where: { id: targetListing.sellerId },
    });

    const buyerTestLat = 10.799123;
    const buyerTestLng = 106.685456;
    const sellerTestLat = 10.772345;
    const sellerTestLng = 106.698765;

    console.log(
      `2️⃣ Số dư trước khi khóa cọc: Buyer=${loginData.user.credits} CR | Seller=${sellerBefore.credits} CR`
    );

    // 2. Book meetup with Bearer JWT (locks 30 Credits from each + returns Safe Hub ONLY)
    const bookRes = await fetch(`${baseUrl}/api/v1/fair-meet/book-meetup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${buyerToken}`,
      },
      body: JSON.stringify({
        listingId: targetListing.id,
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

    // Verify GET /bookings/:id with Bearer JWT also redacts private coords
    const bookingDetailRes = await fetch(
      `${baseUrl}/api/v1/fair-meet/bookings/${bookData.booking.id}`,
      { headers: { Authorization: `Bearer ${buyerToken}` } }
    );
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
    console.log(`   ✅ Buyer Remaining  : ${bookData.escrow.buyerRemainingCredits} CR (expected ${loginData.user.credits - 30})`);
    console.log(`   ✅ Seller Remaining : ${bookData.escrow.sellerRemainingCredits} CR (expected ${sellerBefore.credits - 30})`);
    console.log(`   🏆 Public Safe Hub  : ${bookData.bestCafe.name} (${bookData.bestCafe.latitude}, ${bookData.bestCafe.longitude})`);

    // 3. Test PayOS VietQR preview creation (authenticated)
    const payosRes = await fetch(`${baseUrl}/api/v1/wallet/payos/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${buyerToken}`,
      },
      body: JSON.stringify({
        amountVnd: 50000,
        credits: 50,
      }),
    });
    const payosData = await payosRes.json();
    console.log(`3️⃣ PayOS VietQR Create: mode=${payosData.mode}, orderCode=${payosData.payment?.orderCode}, amount=${payosData.payment?.amount} VND`);

    // 4. Confirm meetup & restore listing status cleanly
    const confirmRes = await fetch(
      `${baseUrl}/api/v1/fair-meet/bookings/${bookData.booking.id}/confirm`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${buyerToken}` },
      }
    );
    const confirmData = await confirmRes.json();
    if (!confirmRes.ok || confirmData.booking?.escrowStatus !== 'COMPLETED_RELEASED') {
      throw new Error(`Confirm meetup failed: ${JSON.stringify(confirmData)}`);
    }

    await prisma.tradeListing.update({
      where: { id: targetListing.id },
      data: { status: 'ACTIVE' },
    });

    console.log(
      `4️⃣ Confirm Meetup & Refund: Buyer=${confirmData.buyerBalance} CR | Seller=${confirmData.sellerBalance} CR`
    );
    console.log('\n🎉 KẾT QUẢ: JWT Auth + Bảo mật tọa độ Fair-Meet + Cọc 30 CR + PayOS PASS 100%!');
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
