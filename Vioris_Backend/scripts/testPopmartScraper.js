require('dotenv').config();
const {
  scrapePopmartProduct,
  verifyIphone15Fingerprint,
  shutdownPopmartTLS,
  PopmartSet,
} = require('../src/services/popmartScraper.service');
const prisma = require('../src/config/prisma');

async function runPopmartTest() {
  console.log('==============================================================');
  console.log('📱 VIORIS POPMART SCRAPER - SAFARI IPHONE 15 TLS BYPASS TEST');
  console.log('==============================================================\n');

  try {
    console.log('1️⃣ Kiểm tra TLS JA4 & Akamai HTTP/2 Fingerprint (Safari iPhone 15)...');
    try {
      const fp = await verifyIphone15Fingerprint();
      console.log('   ✅ Profile          :', fp.profile);
      console.log('   ✅ ClientIdentifier :', fp.clientIdentifier);
      console.log('   ✅ Protocol         :', fp.usedProtocol);
      console.log('   ✅ TLS JA4          :', fp.ja4);
      console.log('   ✅ Akamai H2 Hash   :', fp.akamaiFingerprintHash);
    } catch (fpErr) {
      console.warn('   ⚠️ Fingerprint echo server skipped:', fpErr.message);
    }

    console.log('\n2️⃣ Cào sản phẩm PopMart Set #40 (Labubu Exciting Macaron)...');
    const result1 = await scrapePopmartProduct({
      setId: PopmartSet.EXCITING_MACARON,
      url: 'https://www.popmart.com/us/pop-now/set/40',
      profileIndex: 0,
    });

    console.log(`   ✅ HTTP Status      : ${result1.httpStatus} (${result1.statusText})`);
    console.log(`   ✅ Bypassed 403     : ${result1.bypassedProtection ? 'YES (200 OK)' : 'NO'}`);
    console.log(`   ✅ Protocol         : ${result1.usedProtocol}`);
    console.log(`   ✅ Latency          : ${result1.latencyMs} ms`);
    console.log(`   ✅ Product Name     : ${result1.product.productName}`);
    console.log(`   ✅ Page Title       : ${result1.product.pageTitle}`);
    console.log(`   ✅ Target URL       : ${result1.product.targetUrl}`);
    console.log(`   ✅ Payload Size     : ${result1.responseStats.contentLengthBytes} bytes`);

    console.log('\n3️⃣ Cào sản phẩm PopMart UK (popmart.com/gb) Set #40 (Labubu Exciting Macaron)...');
    const resultUk = await scrapePopmartProduct({
      region: 'UK',
      setId: PopmartSet.EXCITING_MACARON,
      profileIndex: 1,
    });

    console.log(`   ✅ Region/Currency  : ${resultUk.region} / ${resultUk.currency}`);
    console.log(`   ✅ HTTP Status      : ${resultUk.httpStatus} (${resultUk.statusText})`);
    console.log(`   ✅ Target URL       : ${resultUk.product.targetUrl}`);
    console.log(`   ✅ Price Breakdown  : £${resultUk.product.price} | $${resultUk.product.basePriceUsd} USD`);
    console.log(`   ✅ Latency          : ${resultUk.latencyMs} ms`);

    console.log('\n4️⃣ Cào sản phẩm PopMart US Set #195 (Labubu Big Into Energy)...');
    const result2 = await scrapePopmartProduct({
      region: 'US',
      setId: PopmartSet.BIG_INTO_ENERGY,
      url: 'https://www.popmart.com/us/pop-now/set/195',
      profileIndex: 2,
    });

    console.log(`   ✅ HTTP Status      : ${result2.httpStatus} (${result2.statusText})`);
    console.log(`   ✅ Product Name     : ${result2.product.productName}`);
    console.log(`   ✅ Latency          : ${result2.latencyMs} ms`);

    if (result1.httpStatus !== 200 || resultUk.httpStatus !== 200) {
      throw new Error(`Expected 200 OK from PopMart US & UK, got US=${result1.httpStatus}, UK=${resultUk.httpStatus}`);
    }

    console.log('\n🎉 KẾT QUẢ: Vượt Akamai/Cloudflare thành công 200 OK (Không dính 403 Forbidden)!');
  } finally {
    await shutdownPopmartTLS();
    await prisma.$disconnect();
  }
}

runPopmartTest().catch((err) => {
  console.error('❌ PopMart Scraper Test Failed:', err);
  process.exit(1);
});

