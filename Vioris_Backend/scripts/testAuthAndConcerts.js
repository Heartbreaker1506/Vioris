require('dotenv').config();
const app = require('../src/server');
const prisma = require('../src/config/prisma');
const { shutdownPopmartTLS } = require('../src/services/popmartScraper.service');

async function runAuthAndConcertTests() {
  console.log('==============================================================');
  console.log('🔐🎫 VIORIS DEMO AUTH, SMARTQUEUE, CONCERT & CORS E2E TEST');
  console.log('==============================================================\n');

  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const testEmail = `kiet.e2e.${Date.now()}@vioris.io`;
  let createdTestUserId = null;

  try {
    // 1. Verify CORS headers for http://localhost:5173
    const corsRes = await fetch(`${baseUrl}/api/v1/health`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'POST',
      },
    });
    const allowOrigin = corsRes.headers.get('access-control-allow-origin');
    const allowCreds = corsRes.headers.get('access-control-allow-credentials');
    console.log(`1️⃣ CORS Preflight (localhost:5173): status=${corsRes.status}, Allow-Origin=${allowOrigin}, Credentials=${allowCreds}`);
    if (allowOrigin !== 'http://localhost:5173') {
      throw new Error(`Expected Access-Control-Allow-Origin=http://localhost:5173, got ${allowOrigin}`);
    }

    // 2. Quick Demo Login -> auto grants 100 Credits & returns Bearer JWT accessToken
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/demo-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testEmail,
        fullName: 'Kiệt QA Tester',
        countryCode: 'VN',
        preferredCurrency: 'VND',
      }),
    });
    const loginData = await loginRes.json();
    createdTestUserId = loginData.user?.id;
    const accessToken = loginData.accessToken;
    console.log(
      `2️⃣ Demo Login: email=${loginData.user?.email} | credits=${loginData.user?.credits} | hasJWT=${Boolean(accessToken)}`
    );
    if (!loginRes.ok || !accessToken || loginData.user?.credits !== 100) {
      throw new Error(`Demo login failed: ${JSON.stringify(loginData)}`);
    }

    // 3. List Concert Tickets (Ticketbox VN + Melon Ticket International)
    const concertsRes = await fetch(`${baseUrl}/api/v1/concerts?currency=USD`);
    const concertsData = await concertsRes.json();
    console.log(`3️⃣ GET /api/v1/concerts: total=${concertsData.count} concert targets`);
    const firstConcert = concertsData.concerts?.[0];
    if (!concertsRes.ok || concertsData.count < 11) {
      throw new Error(`Expected >= 11 concert targets (7 VN + 4 Intl), got ${concertsData.count}`);
    }

    // 4. Stake 30 Credits to join SmartQueue with Bearer JWT, then cancel & refund
    const joinRes = await fetch(`${baseUrl}/api/v1/queues/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        targetId: firstConcert.id,
        creditsStaked: 30,
      }),
    });
    const joinData = await joinRes.json();
    console.log(
      `4️⃣ Join SmartQueue (stake 30 CR): position=#${joinData.queue?.position} | remaining=${joinData.remainingCredits} CR`
    );
    if (joinRes.status !== 201 || joinData.remainingCredits !== 70) {
      throw new Error(`Expected 70 remaining credits after 30 stake, got ${JSON.stringify(joinData)}`);
    }

    const cancelRes = await fetch(`${baseUrl}/api/v1/queues/${joinData.queue.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const cancelData = await cancelRes.json();
    console.log(`   ↩️ Cancel & Refund SmartQueue: newBalance=${cancelData.newBalance} CR`);
    if (cancelData.newBalance !== 100) {
      throw new Error(`Expected refund back to 100 CR, got ${cancelData.newBalance}`);
    }

    // 5. Book Meetup with 30 Credits escrow using Bearer JWT + confirm refund
    const tradesRes = await fetch(`${baseUrl}/api/v1/trades`);
    const tradesData = await tradesRes.json();
    const vnListing = tradesData.listings.find((l) => l.countryCode === 'VN') || tradesData.listings[0];

    const bookRes = await fetch(`${baseUrl}/api/v1/fair-meet/book-meetup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        listingId: vnListing.id,
        buyerLocation: { lat: 10.7992, lng: 106.6852 },
        sellerLocation: { lat: 10.7725, lng: 106.6980 },
      }),
    });
    const bookData = await bookRes.json();
    console.log(
      `5️⃣ Book Meetup Escrow: status=${bookData.booking?.escrowStatus} | buyerRemaining=${bookData.escrow?.buyerRemainingCredits} CR | cafe=${bookData.bestCafe?.name}`
    );
    if (bookRes.status !== 201 || bookData.escrow?.buyerRemainingCredits !== 70) {
      throw new Error(`Expected 70 buyer credits after 30 escrow lock, got ${JSON.stringify(bookData)}`);
    }

    const confirmRes = await fetch(
      `${baseUrl}/api/v1/fair-meet/bookings/${bookData.booking.id}/confirm`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    const confirmData = await confirmRes.json();
    await prisma.tradeListing.update({
      where: { id: vnListing.id },
      data: { status: 'ACTIVE' },
    });
    console.log(`   ↩️ Confirm Meetup & Refund: buyerBalance=${confirmData.buyerBalance} CR`);

    // 6. Scan Ticketbox VN, Melon Global, Ticketmaster & AXS via node-tls-client + JWT Bearer
    const scanRes = await fetch(`${baseUrl}/api/v1/concerts/scan-all`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const scanData = await scanRes.json();
    console.log(
      `6️⃣ Concert Scan-All: Ticketbox=${scanData.monitors?.ticketboxVN?.httpStatus} | Melon=${scanData.monitors?.melonGlobal?.httpStatus} | Ticketmaster=${scanData.monitors?.ticketmaster?.httpStatus} | AXS=${scanData.monitors?.axs?.httpStatus} | totalConcerts=${scanData.totalConcertsInDb}`
    );
    if (!scanRes.ok || scanData.totalConcertsInDb < 15) {
      throw new Error(`Expected >= 15 concerts across Ticketbox/Melon/Ticketmaster/AXS, got ${scanData.totalConcertsInDb}`);
    }

    console.log('\n🎉 KẾT QUẢ: CORS localhost:5173, Demo Auth + JWT, SmartQueue, Book Meetup 30 CR & Concert Monitors PASS 100%!');
  } finally {
    if (createdTestUserId) {
      await prisma.user.delete({ where: { id: createdTestUserId } }).catch(() => {});
    }
    server.close();
    await shutdownPopmartTLS();
    await prisma.$disconnect();
  }
}

runAuthAndConcertTests().catch((err) => {
  console.error('❌ Auth & Concert E2E Test Failed:', err);
  process.exit(1);
});
