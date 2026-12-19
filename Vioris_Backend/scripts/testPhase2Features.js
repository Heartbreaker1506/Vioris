require('dotenv').config();
const fs = require('fs');
const zlib = require('zlib');
const assert = require('assert');
const app = require('../src/server');
const prisma = require('../src/config/prisma');
const {
  loadWatchlist,
  filterAuthenticListings,
  matchesMainWatchlist,
} = require('../src/services/watchlist.service');
const {
  evaluateResaleListings,
  computeRoiMetrics,
} = require('../src/services/resaleMonitor.service');
const {
  getTlsRotationStats,
  PRIMARY_TLS_PROFILES,
  FALLBACK_TLS_PROFILES,
} = require('../src/services/tlsRotation.service');
const { shutdownPopmartTLS } = require('../src/services/popmartScraper.service');
const { formatSafeErrorMessage } = require('../src/middleware/error.middleware');
const { runDatabaseBackup } = require('./backupDatabase');

async function testSseStreamReceivesRestock(baseUrl, token) {
  const controller = new AbortController();
  const res = await fetch(
    `${baseUrl}/api/v1/monitor/stream?token=${encodeURIComponent(token)}`,
    { signal: controller.signal }
  );

  if (res.status !== 200 || !String(res.headers.get('content-type') || '').includes('text/event-stream')) {
    controller.abort();
    throw new Error(`SSE /monitor/stream failed: status=${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let sawConnected = false;
  let restockEventData = null;

  // Trigger test-alert right after stream opens
  const alertTimer = setTimeout(async () => {
    try {
      await fetch(`${baseUrl}/api/v1/monitor/test-alert`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          skuCode: 'PM-675-MAC-SEC',
          name: 'Labubu Exciting Macaron Secret QA Alarm',
        }),
      });
    } catch (_) {}
  }, 150);

  const timeoutTimer = setTimeout(() => controller.abort(), 5000);

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      if (buffer.includes('event: connected')) {
        sawConnected = true;
      }
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() || '';
      for (const block of blocks) {
        if (block.includes('event: restock')) {
          const dataLine = block
            .split('\n')
            .find((l) => l.startsWith('data:'));
          if (dataLine) {
            restockEventData = JSON.parse(dataLine.slice(5).trim());
          }
        }
      }
      if (sawConnected && restockEventData) break;
    }
  } finally {
    clearTimeout(alertTimer);
    clearTimeout(timeoutTimer);
    controller.abort();
    await reader.cancel().catch(() => {});
  }

  assert.strictEqual(sawConnected, true, 'Expected SSE connected event');
  assert.ok(restockEventData && restockEventData.skuCode === 'PM-675-MAC-SEC', 'Expected SSE restock payload');
  return restockEventData;
}

async function runPhase2Verification() {
  console.log('==============================================================');
  console.log('🛰️🛡️ VIORIS PHASE 2 SUITE: WATCHLIST V2 + ANTI-FAKE + ROI% +');
  console.log('   TICKETMASTER/AXS + TLS FALLBACK + SSE + RATE-LIMIT + BACKUP');
  console.log('==============================================================\n');

  const prevNodeEnv = process.env.NODE_ENV;
  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  let tempUserId = null;
  let backupInfo = null;

  try {
    // 1. Watchlist V2 & Anti-Fake Filter Verification
    const watchlist = loadWatchlist();
    for (const requiredKw of [
      'Labubu Exciting Macaron',
      'Have a Seat',
      'Big Into Energy',
      'Crybaby Sunset',
      'Skullpanda',
      'Ticketmaster',
      'AXS',
      'Ticketbox',
    ]) {
      assert.ok(
        watchlist.mainKeywords.some((k) => k.toLowerCase().includes(requiredKw.toLowerCase())),
        `Missing Watchlist V2 keyword: ${requiredKw}`
      );
    }

    assert.strictEqual(matchesMainWatchlist('POP MART Labubu Exciting Macaron Seal', watchlist), true);

    const mockScrapeSamples = [
      { title: 'Pop Mart Labubu Exciting Macaron Full Seal Chinh Hang', priceVnd: 920000 },
      { title: 'Labubu Exciting Macaron Official Store Brand New', priceVnd: 960000 },
      { title: 'Labubu Macaron Rep 1:1 Super Fake Gia Re', priceVnd: 150000 },
      { title: 'Vo hop rong Labubu Box Only', priceVnd: 90000 },
      { title: 'Labubu Macaron suspicious cheap', priceVnd: 120000 },
    ];
    const filtered = filterAuthenticListings(mockScrapeSamples, { retailPriceVnd: 450000 });
    assert.strictEqual(filtered.stats.authenticCount, 2, 'Should keep 2 authentic listings');
    assert.strictEqual(filtered.stats.rejectedCount, 3, 'Should reject 3 fake/box/too-cheap listings');

    const resaleEval = evaluateResaleListings({
      rawListings: mockScrapeSamples,
      retailPriceVnd: 450000,
    });
    assert.strictEqual(resaleEval.usedLiveMarketMedian, true);
    assert.strictEqual(resaleEval.resaleRefVnd, 940000);
    assert.strictEqual(resaleEval.roiPercent, 108.9);
    const { roiPercent } = computeRoiMetrics(450000, 940000);
    assert.strictEqual(roiPercent, 108.9);
    console.log(
      `1️⃣ Watchlist V2 & Anti-Fake + ROI%: keywords=${watchlist.mainKeywords.length} | filtered=${filtered.stats.authenticCount}/${filtered.stats.totalChecked} authentic | median=${resaleEval.resaleRefVnd} VND (ROI ${resaleEval.roiPercent}%)`
    );

    // 2. TLS Fallback Pool Verification
    assert.ok(PRIMARY_TLS_PROFILES.length >= 3, 'Expected >= 3 Safari primary TLS profiles');
    assert.ok(FALLBACK_TLS_PROFILES.length >= 4, 'Expected >= 4 Chrome/Safari/Firefox fallback profiles');
    const tlsStats = getTlsRotationStats();
    console.log(
      `2️⃣ TLS Rotation Engine: primary=${tlsStats.primaryProfilesCount} Safari iOS | fallback=${tlsStats.fallbackProfilesCount} Chrome/Safari/Firefox | curlImpersonate=${tlsStats.curlImpersonateEnabled}`
    );

    // 3. Health SSE flag & Expanded Concert Platforms (Ticketbox, Melon, Ticketmaster, AXS)
    const healthRes = await fetch(`${baseUrl}/api/v1/health`);
    const healthData = await healthRes.json();
    assert.strictEqual(healthRes.status, 200);
    assert.strictEqual(healthData.sseSupported, true);
    assert.strictEqual(healthData.autoMonitor?.sseSupported, true);

    const concertsRes = await fetch(`${baseUrl}/api/v1/concerts?currency=USD`);
    const concertsData = await concertsRes.json();
    const platforms = new Set((concertsData.concerts || []).map((c) => c.platform));
    for (const p of ['TICKETBOX', 'MELON_TICKET', 'TICKETMASTER', 'AXS']) {
      assert.ok(platforms.has(p), `Missing concert platform ${p} in /api/v1/concerts`);
    }
    assert.ok(typeof concertsData.concerts[0].roiPercent === 'number', 'Concert item should include roiPercent');
    console.log(
      `3️⃣ Health SSE + Concerts: sseSupported=true | concertCount=${concertsData.count} | platforms=${Array.from(platforms).join(', ')}`
    );

    // 4. Register QA user, verify JWT guards across sensitive routes + RateLimit headers
    const regRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `phase2.qa.${Date.now()}@vioris.io`,
        password: 'Phase2QaPassword#2026',
        fullName: 'Phase 2 QA',
        countryCode: 'US',
        preferredCurrency: 'USD',
      }),
    });
    assert.ok(regRes.headers.get('ratelimit-limit'), 'Expected RateLimit-Limit header on auth route');
    const regData = await regRes.json();
    tempUserId = regData.user?.id;
    const token = regData.accessToken;
    assert.ok(token, 'Expected JWT token');

    // Protected route audit (all must return 401 when unauthenticated)
    const protectedProbes = [
      ['GET', '/api/v1/monitor/stream'],
      ['GET', '/api/v1/monitor/watchlist'],
      ['POST', '/api/v1/monitor/trigger'],
      ['POST', '/api/v1/monitor/test-alert'],
      ['POST', '/api/v1/concerts/ticketmaster/scan'],
      ['POST', '/api/v1/concerts/axs/scan'],
      ['POST', '/api/v1/popmart/resale/scan'],
      ['POST', '/api/v1/auth/topup-demo'],
      ['POST', '/api/v1/wallet/payos/confirm-webhook'],
    ];
    for (const [method, endpoint] of protectedProbes) {
      const r = await fetch(`${baseUrl}${endpoint}`, { method });
      assert.strictEqual(r.status, 401, `Expected 401 for unauthenticated ${method} ${endpoint}, got ${r.status}`);
    }
    console.log(`4️⃣ Rate Limit & JWT Guard Audit: ${protectedProbes.length}/${protectedProbes.length} protected endpoints rejected unauthenticated requests (401)`);

    // 5. Real-Time SSE Stream + Live Test Alert Push
    const restockEvt = await testSseStreamReceivesRestock(baseUrl, token);
    console.log(`5️⃣ Real-Time SSE Push: received live 'restock' event for ${restockEvt.skuCode} (${restockEvt.name})`);

    // 6. Production Mode Error Suppression & Demo-Auth Lockout Check
    process.env.NODE_ENV = 'production';
    const maskedErr = formatSafeErrorMessage(new Error('SELECT * FROM secret_table failed at pg_pool.js:42'), 500);
    assert.strictEqual(maskedErr, 'Internal server error', 'Expected 500 message hidden in NODE_ENV=production');

    const prodDemoRes = await fetch(`${baseUrl}/api/v1/auth/demo-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preset: 'BUYER_VN' }),
    });
    assert.strictEqual(prodDemoRes.status, 403, 'Expected demo-login locked (403) in NODE_ENV=production');
    process.env.NODE_ENV = prevNodeEnv || 'development';
    console.log('6️⃣ Production Security: 500 stack/SQL internals masked + demo-login locked (403) in NODE_ENV=production');

    // Clean temporary QA user BEFORE taking DB backup snapshot
    if (tempUserId) {
      await prisma.user.delete({ where: { id: tempUserId } }).catch(() => {});
      tempUserId = null;
    }

    // 7. Daily Database Backup Script Verification
    backupInfo = await runDatabaseBackup();
    assert.ok(fs.existsSync(backupInfo.jsonGzPath), 'Backup .json.gz file should exist');
    const parsedBackup = JSON.parse(zlib.gunzipSync(fs.readFileSync(backupInfo.jsonGzPath)).toString('utf8'));
    assert.ok(parsedBackup.tables?.ScarcityTarget?.length >= 50, 'Backup should contain >= 50 ScarcityTarget rows');
    assert.ok(parsedBackup.tables?.PartnerVenue?.length >= 70, 'Backup should contain >= 70 PartnerVenue rows');
    assert.strictEqual(
      parsedBackup.tables.User.every((u) => !('passwordHash' in u)),
      true,
      'Backup User export must redact passwordHash'
    );
    console.log(`7️⃣ Daily Backup Verified: ${backupInfo.sizeBytes} bytes gzip | tables exported safely without passwordHash`);

    console.log('\n🎉 KẾT QUẢ: TOÀN BỘ PHASE 2 BACKEND DELIVERABLES (WATCHLIST V2, ANTI-FAKE, ROI%, TICKETMASTER/AXS, TLS FALLBACK, SSE, RATE-LIMIT, PROD SECURITY, BACKUP) PASS 100%!');
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;

    if (tempUserId) await prisma.user.delete({ where: { id: tempUserId } }).catch(() => {});
    server.close();
    await shutdownPopmartTLS();
    await prisma.$disconnect();
  }
}

runPhase2Verification().catch((err) => {
  console.error('❌ Phase 2 Verification Failed:', err);
  process.exit(1);
});
