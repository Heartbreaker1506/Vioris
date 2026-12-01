require('dotenv').config();
const app = require('../src/server');
const prisma = require('../src/config/prisma');
const { shutdownPopmartTLS } = require('../src/services/popmartScraper.service');

async function runBookMeetupTest() {
  console.log('==============================================================');
  console.log('🤝 VIORIS C2C BOOK-MEETUP & 30-CREDIT ESCROW + OSRM TEST');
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
    const targetListing = tradesData.listings[0];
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

    console.log(
      `2️⃣ Số dư trước khi khóa cọc: Buyer=${buyer.credits} CR | Seller=${sellerBefore.credits} CR`
    );

    // 2. Book meetup (locks 30 Credits from each + calculates OSRM midpoint cafe & GeoJSON)
    const bookRes = await fetch(`${baseUrl}/api/v1/fair-meet/book-meetup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        listingId: targetListing.id,
        buyerId: buyer.id,
        buyerLocation: { lat: 10.7992, lng: 106.6852 }, // Phú Nhuận
        sellerLocation: { lat: 10.7725, lng: 106.6980 }, // Quận 1
        notes: 'Test giao dịch Fair-Meet chống bùng kèo',
      }),
    });

    const bookData = await bookRes.json();
    if (bookRes.status !== 201 || !bookData.success) {
      throw new Error(`book-meetup failed: ${JSON.stringify(bookData)}`);
    }

    console.log(`   ✅ Booking ID       : ${bookData.booking.id}`);
    console.log(`   ✅ Escrow Status    : ${bookData.booking.escrowStatus}`);
    console.log(`   ✅ Deposit Per Party: ${bookData.escrow.depositPerParty} Credits (Total locked: ${bookData.escrow.totalLockedCredits})`);
    console.log(`   ✅ Buyer Remaining  : ${bookData.escrow.buyerRemainingCredits} CR (expected ${buyer.credits - 30})`);
    console.log(`   ✅ Seller Remaining : ${bookData.escrow.sellerRemainingCredits} CR (expected ${sellerBefore.credits - 30})`);
    console.log(`   🏆 Best Midpoint Cafe: ${bookData.bestCafe.name} (${bookData.bestCafe.address})`);
    console.log(`   🗺️ GeoJSON Features : ${bookData.geoJSON.features.length} features (${bookData.osrmEngine.matrixProvider})`);

    if (
      bookData.escrow.buyerRemainingCredits !== buyer.credits - 30 ||
      bookData.escrow.sellerRemainingCredits !== sellerBefore.credits - 30
    ) {
      throw new Error('Escrow deduction mismatch!');
    }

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

    // 4. Confirm meetup so test leaves DB balances & listing clean (or test complete lifecycle)
    const confirmRes = await fetch(
      `${baseUrl}/api/v1/fair-meet/bookings/${bookData.booking.id}/confirm`,
      { method: 'POST' }
    );
    const confirmData = await confirmRes.json();
    if (!confirmRes.ok || confirmData.booking?.escrowStatus !== 'COMPLETED_RELEASED') {
      throw new Error(`Confirm meetup failed: ${JSON.stringify(confirmData)}`);
    }

    // Re-activate listing for future demos
    await prisma.tradeListing.update({
      where: { id: targetListing.id },
      data: { status: 'ACTIVE' },
    });

    console.log(
      `4️⃣ Confirm & Release Escrow: Buyer=${confirmData.buyerBalance} CR | Seller=${confirmData.sellerBalance} CR`
    );
    console.log('\n🎉 KẾT QUẢ: POST /api/v1/fair-meet/book-meetup, cọc 30 Credits & OSRM GeoJSON hoạt động chuẩn xác!');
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

