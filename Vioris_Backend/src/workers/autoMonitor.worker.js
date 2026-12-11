require('dotenv').config();
const prisma = require('../config/prisma');
const {
  scrapePopmartProduct,
  PopmartSet,
  shutdownPopmartTLS,
} = require('../services/popmartScraper.service');
const { scanShopifySite } = require('../services/shopifyMonitor.service');
const {
  scanTicketboxEvent,
  scanMelonTicketEvent,
} = require('../services/concertMonitor.service');

const DEFAULT_INTERVAL_SEC = Number(process.env.MONITOR_INTERVAL_SEC || 120);

const workerState = {
  enabled: false,
  isRunning: false,
  intervalSec: DEFAULT_INTERVAL_SEC,
  cycleCount: 0,
  lastRunAt: null,
  lastCompletedAt: null,
  lastError: null,
  lastSummary: null,
};

let timerHandle = null;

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
}

/**
 * Execute one full background Watchlist scan cycle:
 * 1. Load active Watchlist targets from PostgreSQL (PopMart US/UK, Shopify, Ticketbox, Melon)
 * 2. Scrape PopMart US/UK via node-tls-client & shopify-restock-monitor
 * 3. Scrape Concert Watchlist (Ticketbox VN & Melon Ticket Global)
 * 4. Sync stockStatus + lastHttpStatus + DropAlertLog to PostgreSQL
 */
async function runMonitorCycle() {
  if (workerState.isRunning) {
    return { skipped: true, reason: 'Previous monitor cycle still running' };
  }

  workerState.isRunning = true;
  workerState.lastRunAt = new Date().toISOString();
  workerState.lastError = null;

  const summary = {
    popmartChecked: [],
    shopifyChecked: [],
    concertsChecked: [],
    restockAlertsCreated: 0,
    startedAt: workerState.lastRunAt,
  };

  try {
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

    // 1. PopMart US & UK Watchlist (prioritize targets with queued users or Pop-Now sets)
    const popmartTargets = watchlist.filter((t) =>
      String(t.platform || '').startsWith('POPMART')
    );
    const popmartSetIds = Array.from(
      new Set(
        popmartTargets
          .filter((t) => t.spuExtId && /^\d+$/.test(t.spuExtId))
          .map((t) => Number(t.spuExtId))
      )
    );
    const setsToScan =
      popmartSetIds.length > 0
        ? popmartSetIds.slice(0, 2)
        : [PopmartSet.EXCITING_MACARON, PopmartSet.BIG_INTO_ENERGY];

    const rotationIdx = workerState.cycleCount % 2;
    const activeRegions = rotationIdx === 0 ? ['US', 'UK'] : ['UK', 'US'];

    for (const region of activeRegions) {
      for (const setId of setsToScan) {
        try {
          const res = await scrapePopmartProduct({
            region,
            setId,
            useCache: false,
            syncDatabase: true,
          });
          summary.popmartChecked.push({
            region,
            setId,
            httpStatus: res.httpStatus,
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

    // 2. Optional Shopify domains configured in ScarcityTarget.shopifyDomain or env
    const shopifyDomains = Array.from(
      new Set([
        ...watchlist.map((t) => t.shopifyDomain).filter(Boolean),
        ...(process.env.WATCHLIST_SHOPIFY_SITES || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ])
    ).slice(0, 2);

    for (const site of shopifyDomains) {
      try {
        const sh = await scanShopifySite(site, {
          keywords: ['labubu', 'pop mart', 'crybaby', 'skullpanda'],
        });
        summary.shopifyChecked.push({
          site,
          mode: sh.mode,
          httpStatus: sh.httpStatus,
          newItems: sh.newItems?.length || 0,
          restocks: sh.restocks?.length || 0,
        });
      } catch (err) {
        summary.shopifyChecked.push({ site, error: err.message });
      }
    }

    // 3. Concert Tickets Watchlist (Ticketbox VN + Melon Ticket Global)
    const [tbRes, melonRes] = await Promise.all([
      scanTicketboxEvent().catch((e) => ({
        platform: 'TICKETBOX',
        success: false,
        error: e.message,
      })),
      scanMelonTicketEvent({ prodId: '209561' }).catch((e) => ({
        platform: 'MELON_TICKET',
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
      }
    );

    workerState.cycleCount += 1;
    workerState.lastCompletedAt = new Date().toISOString();
    workerState.lastSummary = {
      ...summary,
      watchlistTotalTargets: watchlist.length,
      completedAt: workerState.lastCompletedAt,
    };

    return workerState.lastSummary;
  } catch (err) {
    workerState.lastError = err.message;
    throw err;
  } finally {
    workerState.isRunning = false;
  }
}

function startAutoMonitorWorker(intervalSec = DEFAULT_INTERVAL_SEC) {
  if (timerHandle) return;
  const safeIntervalSec = Math.max(30, Number(intervalSec || DEFAULT_INTERVAL_SEC));
  workerState.enabled = true;
  workerState.intervalSec = safeIntervalSec;

  // Run initial warm-up scan slightly after startup so server boots fast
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

  console.log(`🛰️  [AutoMonitor] Background Watchlist Worker started (every ${safeIntervalSec}s)`);
}

function stopAutoMonitorWorker() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
  workerState.enabled = false;
}

function getMonitorStatus() {
  return { ...workerState };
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
