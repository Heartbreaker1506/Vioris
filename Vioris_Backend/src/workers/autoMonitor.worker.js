require('dotenv').config();
const prisma = require('../config/prisma');
const {
  scrapePopmartProduct,
  PopmartSet,
  shutdownPopmartTLS,
} = require('../services/popmartScraper.service');
const {
  shopifyEvents,
  scanShopifySite,
} = require('../services/shopifyMonitor.service');
const {
  scanTicketboxEvent,
  scanMelonTicketEvent,
  scanTicketmasterEvents,
  scanAxsEvents,
} = require('../services/concertMonitor.service');
const {
  loadWatchlist,
  matchesMainWatchlist,
} = require('../services/watchlist.service');
const { syncResalePricesAndRoi } = require('../services/resaleMonitor.service');
const { getTlsRotationStats } = require('../services/tlsRotation.service');
const {
  emitRestockAlert,
  getConnectedStreamClientsCount,
} = require('../services/monitorEvents.service');

const DEFAULT_INTERVAL_SEC = Number(process.env.MONITOR_INTERVAL_SEC || 120);
const CYCLE_TIMEOUT_MS = Number(process.env.MONITOR_CYCLE_TIMEOUT_MS || 90000);
const PROBE_TIMEOUT_MS = Number(process.env.MONITOR_PROBE_TIMEOUT_MS || 15000);

const workerState = {
  enabled: false,
  isRunning: false,
  sseSupported: true,
  startedAt: new Date().toISOString(),
  intervalSec: DEFAULT_INTERVAL_SEC,
  cycleCount: 0,
  consecutiveErrors: 0,
  totalRestockAlertsCreated: 0,
  lastRunAt: null,
  lastCompletedAt: null,
  lastError: null,
  lastSummary: null,
};

let timerHandle = null;
let shopifyListenersBound = false;

function withTimeoutGuard(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    if (timer.unref) timer.unref();
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function bindShopifyRealtimeListeners() {
  if (shopifyListenersBound) return;
  shopifyListenersBound = true;

  shopifyEvents.on('restock', (item) => {
    const title = item?.title || 'Shopify Restock';
    if (!matchesMainWatchlist(title)) return;
    emitRestockAlert({
      skuCode: item.handle || 'SHOPIFY-RESTOCK',
      name: title,
      stockStatus: 'IN_STOCK',
      checkoutUrl: item.url || null,
      platform: 'SHOPIFY',
    });
  });

  shopifyEvents.on('newitem', (item) => {
    const title = item?.title || 'Shopify New Release';
    if (!matchesMainWatchlist(title)) return;
    emitRestockAlert({
      skuCode: item.handle || 'SHOPIFY-NEW',
      name: title,
      stockStatus: 'IN_STOCK',
      checkoutUrl: item.url || null,
      platform: 'SHOPIFY',
    });
  });
}

async function recordRestockAlert(target, title, message, checkoutUrl, payload) {
  await prisma.dropAlertLog.create({
    data: {
      targetId: target.id,
      userId: target.userId || null,
      alertType: 'RESTOCK',
      channel: 'PUSH',
      title,
      message,
      checkoutUrl: checkoutUrl || target.targetUrl,
      status: 'SENT',
      payload,
    },
  });

  emitRestockAlert({
    skuCode: target.skuId,
    name: target.name,
    stockStatus: 'IN_STOCK',
    checkoutUrl: checkoutUrl || target.targetUrl,
    platform: target.platform,
    countryCode: target.countryCode,
    targetId: target.id,
    title,
    message,
  });
}

async function executeCycleCore() {
  const watchlistCfg = loadWatchlist();
  const mainKeywordsLower = (watchlistCfg.mainKeywords || []).map((k) =>
    String(k).toLowerCase()
  );

  const summary = {
    watchlistSource: watchlistCfg.sourceType,
    watchlistKeywordsCount: mainKeywordsLower.length,
    popmartChecked: [],
    shopifyChecked: [],
    concertsChecked: [],
    resaleSync: null,
    restockAlertsCreated: 0,
    startedAt: workerState.lastRunAt,
  };

  const watchlist = await prisma.scarcityTarget.findMany({
    where: { isActive: true },
    include: {
      smartQueues: {
        where: { status: 'WAITING' },
        select: { id: true, userId: true },
      },
    },
    orderBy: [{ lastCheckedAt: 'asc' }, { createdAt: 'asc' }],
  });

  // 1. PopMart US & UK Watchlist
  const popmartTargets = watchlist.filter((t) =>
    String(t.platform || '').startsWith('POPMART')
  );
  const popmartSetIds = Array.from(
    new Set([
      ...(watchlistCfg.popmartSets || []),
      ...popmartTargets
        .filter((t) => t.spuExtId && /^\d+$/.test(t.spuExtId))
        .map((t) => Number(t.spuExtId)),
    ])
  );
  const setsToScan =
    popmartSetIds.length > 0
      ? popmartSetIds.slice(0, 2)
      : [PopmartSet.EXCITING_MACARON, PopmartSet.BIG_INTO_ENERGY];

  const baseRegions =
    Array.isArray(watchlistCfg.popmartRegions) && watchlistCfg.popmartRegions.length > 0
      ? watchlistCfg.popmartRegions
      : ['US', 'UK'];
  const activeRegions =
    workerState.cycleCount % 2 === 0 ? baseRegions : [...baseRegions].reverse();

  for (const region of activeRegions) {
    for (const setId of setsToScan) {
      try {
        const res = await withTimeoutGuard(
          scrapePopmartProduct({
            region,
            setId,
            useCache: false,
            syncDatabase: true,
            maxFallbackRotations: 2,
          }),
          PROBE_TIMEOUT_MS,
          `PopMart ${region} #${setId}`
        );

        summary.popmartChecked.push({
          region,
          setId,
          httpStatus: res.httpStatus,
          rotatedTls: Boolean(res.rotatedTlsProfile),
          detectedStockStatus: res.product?.detectedStockStatus || 'UNKNOWN',
          latencyMs: res.latencyMs,
        });

        const matchingTarget = popmartTargets.find(
          (t) => String(t.spuExtId) === String(setId)
        );
        if (
          matchingTarget &&
          res.success &&
          res.product?.detectedStockStatus === 'IN_STOCK' &&
          matchingTarget.stockStatus === 'OUT_OF_STOCK'
        ) {
          await prisma.scarcityTarget.update({
            where: { id: matchingTarget.id },
            data: {
              stockStatus: 'IN_STOCK',
              availableBoxes: Math.max(1, matchingTarget.availableBoxes || 1),
              lastRestockAt: new Date(),
              lastCheckedAt: new Date(),
              lastHttpStatus: res.httpStatus,
            },
          });
          await recordRestockAlert(
            matchingTarget,
            `🎁 ${matchingTarget.name} (${region}) Restock!`,
            `Auto-Monitor phát hiện hàng mở bán trên PopMart ${region}.`,
            res.product.targetUrl,
            { region, setId, httpStatus: res.httpStatus }
          );
          summary.restockAlertsCreated += 1;
        }
      } catch (err) {
        summary.popmartChecked.push({ region, setId, error: err.message });
      }
    }
  }

  // 2. Shopify stores filtered with Watchlist V2 mainKeywords + Anti-Fake Filter
  const shopifyDomains = Array.from(
    new Set([
      ...watchlist.map((t) => t.shopifyDomain).filter(Boolean),
      ...(watchlistCfg.shopifySites || []),
      ...(process.env.WATCHLIST_SHOPIFY_SITES || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ])
  ).slice(0, 2);

  for (const site of shopifyDomains) {
    try {
      const sh = await withTimeoutGuard(
        scanShopifySite(site, {
          keywords: mainKeywordsLower,
          applyAntiFakeFilter: true,
        }),
        PROBE_TIMEOUT_MS,
        `Shopify ${site}`
      );
      summary.shopifyChecked.push({
        site,
        mode: sh.mode,
        httpStatus: sh.httpStatus,
        rejectedFakeCount: sh.rejectedFakeCount || 0,
        newItems: sh.newItems?.length || 0,
        restocks: sh.restocks?.length || 0,
      });
    } catch (err) {
      summary.shopifyChecked.push({ site, error: err.message });
    }
  }

  // 3. Concert Tickets Watchlist (Ticketbox VN, Melon Global, Ticketmaster UK/US, AXS UK/US)
  const [tbRes, melonRes, tmRes, axsRes] = await Promise.all([
    withTimeoutGuard(scanTicketboxEvent(), PROBE_TIMEOUT_MS, 'Ticketbox VN').catch((e) => ({
      platform: 'TICKETBOX',
      success: false,
      error: e.message,
    })),
    withTimeoutGuard(scanMelonTicketEvent({ prodId: '209561' }), PROBE_TIMEOUT_MS, 'Melon Global').catch((e) => ({
      platform: 'MELON_TICKET',
      success: false,
      error: e.message,
    })),
    withTimeoutGuard(scanTicketmasterEvents({ countryCode: 'UK' }), PROBE_TIMEOUT_MS, 'Ticketmaster').catch((e) => ({
      platform: 'TICKETMASTER',
      success: false,
      error: e.message,
    })),
    withTimeoutGuard(scanAxsEvents({ countryCode: 'UK' }), PROBE_TIMEOUT_MS, 'AXS UK').catch((e) => ({
      platform: 'AXS',
      success: false,
      error: e.message,
    })),
  ]);

  summary.concertsChecked.push(
    {
      platform: 'TICKETBOX',
      httpStatus: tbRes.httpStatus || null,
      detectedStockStatus: tbRes.detectedStockStatus || 'ERROR',
      syncedTargetsCount: tbRes.syncedTargetsCount || 0,
    },
    {
      platform: 'MELON_TICKET',
      httpStatus: melonRes.httpStatus || null,
      detectedStockStatus: melonRes.detectedStockStatus || 'ERROR',
      syncedTargetsCount: melonRes.syncedTargetsCount || 0,
    },
    {
      platform: 'TICKETMASTER',
      httpStatus: tmRes.httpStatus || null,
      detectedStockStatus: tmRes.detectedStockStatus || 'ERROR',
      syncedTargetsCount: tmRes.syncedTargetsCount || 0,
    },
    {
      platform: 'AXS',
      httpStatus: axsRes.httpStatus || null,
      detectedStockStatus: axsRes.detectedStockStatus || 'ERROR',
      syncedTargetsCount: axsRes.syncedTargetsCount || 0,
    }
  );

  // 4. Black-market Resale & ROI% Cron Updater (safe batch with anti-fake filter)
  try {
    const resaleBatchSize = Number(process.env.RESALE_CRON_BATCH_SIZE || 3);
    const resaleRes = await withTimeoutGuard(
      syncResalePricesAndRoi({ limit: resaleBatchSize }),
      PROBE_TIMEOUT_MS * 2,
      'Resale & ROI Sync'
    );
    summary.resaleSync = {
      updatedTargets: resaleRes.updatedTargets,
      checkedAt: resaleRes.checkedAt,
    };
  } catch (err) {
    summary.resaleSync = { error: err.message };
  }

  workerState.cycleCount += 1;
  workerState.consecutiveErrors = 0;
  workerState.totalRestockAlertsCreated += summary.restockAlertsCreated;
  workerState.lastCompletedAt = new Date().toISOString();
  workerState.lastSummary = {
    ...summary,
    watchlistTotalTargets: watchlist.length,
    completedAt: workerState.lastCompletedAt,
  };

  return workerState.lastSummary;
}

/**
 * Execute one protected Watchlist cycle with watchdog timeout guard (24h stability)
 */
async function runMonitorCycle() {
  if (workerState.isRunning) {
    return { skipped: true, reason: 'Previous monitor cycle still running' };
  }

  bindShopifyRealtimeListeners();
  workerState.isRunning = true;
  workerState.lastRunAt = new Date().toISOString();
  workerState.lastError = null;

  try {
    return await withTimeoutGuard(
      executeCycleCore(),
      CYCLE_TIMEOUT_MS,
      'Auto-Monitor full cycle'
    );
  } catch (err) {
    workerState.consecutiveErrors += 1;
    workerState.lastError = err.message;
    throw err;
  } finally {
    workerState.isRunning = false;
  }
}

function startAutoMonitorWorker(intervalSec = DEFAULT_INTERVAL_SEC) {
  if (timerHandle) return;
  bindShopifyRealtimeListeners();
  const safeIntervalSec = Math.max(30, Number(intervalSec || DEFAULT_INTERVAL_SEC));
  workerState.enabled = true;
  workerState.intervalSec = safeIntervalSec;

  const initialDelayTimer = setTimeout(() => {
    runMonitorCycle().catch((err) => {
      console.error('[AutoMonitor] Initial cycle error:', err.message);
    });
  }, 5000);
  if (initialDelayTimer.unref) initialDelayTimer.unref();

  timerHandle = setInterval(() => {
    runMonitorCycle().catch((err) => {
      console.error('[AutoMonitor] Cycle error:', err.message);
    });
  }, safeIntervalSec * 1000);
  if (timerHandle.unref) timerHandle.unref();

  console.log(`🛰️  [AutoMonitor] Background Watchlist V2 Worker started (every ${safeIntervalSec}s)`);
}

function stopAutoMonitorWorker() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
  workerState.enabled = false;
}

function getMonitorStatus() {
  const memMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
  const watchlistCfg = loadWatchlist();
  return {
    ...workerState,
    sseSupported: true,
    connectedStreamClients: getConnectedStreamClientsCount(),
    restockAlertsCreated:
      workerState.lastSummary?.restockAlertsCreated ??
      workerState.totalRestockAlertsCreated ??
      0,
    uptimeSec: Math.round(process.uptime()),
    memoryRssMb: memMb,
    watchlist: {
      version: watchlistCfg.version,
      sourceType: watchlistCfg.sourceType,
      mainKeywordsCount: watchlistCfg.mainKeywords.length,
      negativeKeywordsCount: watchlistCfg.antiFakeRules?.negativeKeywords?.length || 0,
    },
    tlsRotation: getTlsRotationStats(),
  };
}

if (require.main === module) {
  console.log('🛰️  Starting standalone Vioris Auto-Monitor Worker...');
  startAutoMonitorWorker(DEFAULT_INTERVAL_SEC);
  runMonitorCycle()
    .then((summary) => {
      console.log('✅ Initial cycle complete:', JSON.stringify(summary, null, 2));
    })
    .catch((err) => {
      console.error('❌ Monitor cycle failed:', err);
    });

  const shutdown = async () => {
    stopAutoMonitorWorker();
    await shutdownPopmartTLS();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = {
  runMonitorCycle,
  startAutoMonitorWorker,
  stopAutoMonitorWorker,
  getMonitorStatus,
};
