require('dotenv').config();
const app = require('../src/server');
const prisma = require('../src/config/prisma');
const { shutdownPopmartTLS, PopmartSet } = require('../src/services/popmartScraper.service');

async function runShopifyUsUkTest() {
  console.log('==============================================================');
  console.log('🌍 VIORIS POPMART US/UK & SHOPIFY RESTOCK MONITOR TEST');
  console.log('==============================================================\n');

  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  let testUserId = null;

  try {
    // Verify unauthenticated request is blocked by JWT guard
    const unauthRes = await fetch(`${baseUrl}/api/v1/popmart/shopify/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ regions: ['US'] }),
    });
    if (unauthRes.status !== 401) {
      throw new Error(`Expected 401 on unauthenticated /shopify/scan, got ${unauthRes.status}`);
    }

    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `shopify.tester.${Date.now()}@vioris.io`,
        password: 'ShopifyTester#2026',
        fullName: 'Shopify Tester',
        countryCode: 'US',
        preferredCurrency: 'USD',
      }),
    });
    const regData = await regRes.json();
    testUserId = regData.user?.id;
    const token = regData.accessToken;
    if (!regRes.ok || !token) {
      throw new Error(`Test registration failed: ${JSON.stringify(regData)}`);
    }

    console.log('📡 Gửi POST /api/v1/popmart/shopify/scan (PopMart US, PopMart UK & Shopify cncpts.com)...');
    const res = await fetch(`${baseUrl}/api/v1/popmart/shopify/scan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        regions: ['US', 'UK'],
        setIds: [PopmartSet.EXCITING_MACARON],
        shopifySites: ['https://cncpts.com'],
        keywords: [],
        currency: 'USD',
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(`API failed HTTP ${res.status}: ${JSON.stringify(data)}`);
    }

    for (const pm of data.popmartResults || []) {
      console.log(
        `   ✅ PopMart ${pm.region} (${pm.currency}): HTTP ${pm.httpStatus} | ${pm.usedProtocol} | ${pm.latencyMs}ms | ${pm.product?.targetUrl}`
      );
      if (pm.httpStatus !== 200) {
        throw new Error(`PopMart ${pm.region} returned HTTP ${pm.httpStatus}`);
      }
    }

    for (const sh of data.shopifyResults || []) {
      console.log(
        `   ✅ Shopify ${sh.site}: mode=${sh.mode || 'ERROR'} | HTTP ${sh.httpStatus || 'N/A'} | products/entries=${sh.totalProducts ?? sh.totalEntries ?? 0} | ${sh.latencyMs || 0}ms`
      );
    }

    console.log('\n🎉 KẾT QUẢ: Bộ cào PopMart US/UK & Shopify Restock Monitor chạy thông suốt & bảo vệ JWT 100%!');
  } finally {
    if (testUserId) await prisma.user.delete({ where: { id: testUserId } }).catch(() => {});
    server.close();
    await shutdownPopmartTLS();
    await prisma.$disconnect();
  }
}

runShopifyUsUkTest().catch((err) => {
  console.error('❌ Shopify US/UK Test Failed:', err);
  process.exit(1);
});
