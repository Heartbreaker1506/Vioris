const cheerio = require('cheerio');
const prisma = require('../config/prisma');
const cacheService = require('../config/redis');
const {
  normalizeCountryCode,
  normalizeCurrency,
  fromBaseUsd,
  buildPriceBreakdown,
} = require('../utils/currency');
const {
  ensureTLSInitialized,
  createIphone15Session,
} = require('./popmartScraper.service');

const INTERNATIONAL_CONCERT_SEEDS = [
  {
    skuId: 'MELON-AESPA-SYNK-GB',
    spuExtId: 'aespa-london-o2',
    name: 'aespa LIVE TOUR SYNK : Complæxity (The O2 Arena, London)',
    category: 'Concert Tickets',
    platform: 'MELON_TICKET',
    countryCode: 'UK',
    targetUrl: 'https://tkglobal.melon.com/main/index.htm?langCd=EN',
    imageUrl: 'https://cdnticket.melon.co.kr/resource/image/upload/product/2024/11/20241115100000_main.jpg',
    basePriceUsd: 202.47,
    retailPriceVnd: 5236000,
    resaleRefVnd: 6588000,
    sourceChannel: 'Melon Ticket Global / AXS UK',
    stockStatus: 'IN_STOCK',
    availableBoxes: 12,
    checkIntervalSec: 20,
  },
  {
    skuId: 'MELON-OR-NYC-US',
    spuExtId: 'olivia-rodrigo-nyc',
    name: 'Olivia Rodrigo - The Unraveled Tour (Barclays Center, NYC)',
    category: 'Concert Tickets',
    platform: 'MELON_TICKET',
    countryCode: 'US',
    targetUrl: 'https://tkglobal.melon.com/main/index.htm?langCd=EN',
    imageUrl: null,
    basePriceUsd: 480.0,
    retailPriceVnd: 12414000,
    resaleRefVnd: 13500000,
    sourceChannel: 'Melon Ticket Global / Ticketmaster US',
    stockStatus: 'LOW_STOCK',
    availableBoxes: 4,
    checkIntervalSec: 15,
  },
  {
    skuId: 'MELON-GA-LA-US',
    spuExtId: 'gracie-abrams-la',
    name: 'Gracie Abrams - The Look at My Life Tour (Kia Forum, LA)',
    category: 'Concert Tickets',
    platform: 'MELON_TICKET',
    countryCode: 'US',
    targetUrl: 'https://tkglobal.melon.com/main/index.htm?langCd=EN',
    imageUrl: null,
    basePriceUsd: 185.0,
    retailPriceVnd: 4785000,
    resaleRefVnd: 5200000,
    sourceChannel: 'Melon Ticket Global / Ticketmaster US',
    stockStatus: 'IN_STOCK',
    availableBoxes: 8,
    checkIntervalSec: 20,
  },
  {
    skuId: 'MELON-IU-HEREH-GLOBAL',
    spuExtId: '209561',
    name: 'IU HEREH World Tour Encore (Melon Ticket Global)',
    category: 'Concert Tickets',
    platform: 'MELON_TICKET',
    countryCode: 'US',
    targetUrl: 'https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=209561',
    imageUrl: null,
    basePriceUsd: 145.0,
    retailPriceVnd: 3750000,
    resaleRefVnd: 4800000,
    sourceChannel: 'Melon Ticket Global',
    stockStatus: 'OUT_OF_STOCK',
    availableBoxes: 0,
    checkIntervalSec: 15,
  },
];

async function ensureInternationalConcerts() {
  const results = [];
  for (const item of INTERNATIONAL_CONCERT_SEEDS) {
    const existing = await prisma.scarcityTarget.findFirst({
      where: { skuId: item.skuId },
    });
    if (existing) {
      results.push(existing);
    } else {
      const created = await prisma.scarcityTarget.create({
        data: {
          ...item,
          price: item.basePriceUsd,
          currency: 'USD',
          isActive: true,
          metadata: {
            monitorEngine: 'melon-ticket-monitor',
            tierType: 'INTERNATIONAL_CONCERT',
          },
        },
      });
      results.push(created);
    }
  }
  return results;
}

/**
 * List all Concert Tickets (both Ticketbox VN & Melon Ticket International)
 */
async function listConcertTickets(filters = {}) {
  await ensureInternationalConcerts();

  const where = {
    isActive: true,
    OR: [
      { platform: { in: ['TICKETBOX', 'MELON_TICKET'] } },
      { category: { contains: 'Concert', mode: 'insensitive' } },
    ],
  };

  if (filters.countryCode) {
    where.countryCode = normalizeCountryCode(filters.countryCode);
  }
  if (filters.platform) {
    where.platform = String(filters.platform).trim().toUpperCase();
  }

  const displayCurrency = normalizeCurrency(filters.currency, 'USD');

  const targets = await prisma.scarcityTarget.findMany({
    where,
    include: {
      smartQueues: {
        where: { status: 'WAITING' },
        orderBy: { priorityScore: 'desc' },
        take: 5,
      },
      dropAlertLogs: {
        orderBy: { detectedAt: 'desc' },
        take: 3,
      },
    },
    orderBy: [{ countryCode: 'asc' }, { createdAt: 'asc' }],
  });

  return targets.map((t) => {
    const baseUsd = Number(t.basePriceUsd || t.price || 0);
    return {
      ...t,
      basePriceUsd: baseUsd,
      retailPriceVnd: t.retailPriceVnd ? Number(t.retailPriceVnd) : null,
      resaleRefVnd: t.resaleRefVnd ? Number(t.resaleRefVnd) : null,
      displayCurrency,
      displayPrice: fromBaseUsd(baseUsd, displayCurrency),
      priceBreakdown: buildPriceBreakdown(baseUsd),
    };
  });
}

/**
 * Scan Ticketbox VN event / storefront via node-tls-client (adapted for ticketbox-autobuy-script)
 */
async function scanTicketboxEvent(options = {}) {
  await ensureTLSInitialized();
  const targetUrl = options.eventUrl || 'https://ticketbox.vn/';
  const startedAt = Date.now();

  const { session, profile } = createIphone15Session(options.profileIndex || 0, {
    headers: {
      'accept-language': 'vi-VN,vi;q=0.9,en-US;q=0.8',
    },
  });

  try {
    const response = await session.get(targetUrl, { followRedirects: true });
    const latencyMs = Date.now() - startedAt;
    const html = await response.text();
    const status = response.status;

    const $ = cheerio.load(html);
    const pageTitle =
      $('title').first().text().trim() ||
      $('meta[property="og:title"]').attr('content') ||
      'Ticketbox Vietnam Events';
    const ogImage = $('meta[property="og:image"]').attr('content') || null;

    const hasSoldOutSignal = /hết vé|sold out|ngừng bán/i.test(html);
    const hasBuySignal = /mua vé|book now|chọn vé|mua ngay|ticketbox/i.test(html);
    const detectedStockStatus =
      status === 200 && hasBuySignal && !hasSoldOutSignal
        ? 'IN_STOCK'
        : status === 200
        ? 'LOW_STOCK'
        : 'OUT_OF_STOCK';

    const cacheKey = `concert:ticketbox:${targetUrl}`;
    await cacheService.set(
      cacheKey,
      { status, pageTitle, detectedStockStatus, checkedAt: new Date().toISOString() },
      120
    );

    // Sync TICKETBOX rows in PostgreSQL
    const dbWhere = options.targetId
      ? { id: options.targetId }
      : { platform: 'TICKETBOX' };

    const updated = await prisma.scarcityTarget.updateMany({
      where: dbWhere,
      data: {
        lastHttpStatus: status,
        lastCheckedAt: new Date(),
        ...(status === 200 ? { stockStatus: detectedStockStatus } : {}),
      },
    });

    return {
      success: status >= 200 && status < 400,
      platform: 'TICKETBOX',
      countryCode: 'VN',
      httpStatus: status,
      usedProtocol: response.usedProtocol || 'HTTP/2.0',
      tlsProfile: profile.name,
      latencyMs,
      eventUrl: targetUrl,
      pageTitle,
      ogImage,
      detectedStockStatus,
      syncedTargetsCount: updated.count,
      payloadBytes: html.length,
      checkedAt: new Date().toISOString(),
    };
  } finally {
    await session.close();
  }
}

/**
 * Scan Melon Ticket Global (adapted for melon-ticket-monitor)
 */
async function scanMelonTicketEvent(options = {}) {
  await ensureTLSInitialized();
  await ensureInternationalConcerts();

  const prodId = options.prodId ? String(options.prodId).trim() : null;
  const targetUrl =
    options.eventUrl ||
    (prodId
      ? `https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=${encodeURIComponent(prodId)}`
      : 'https://tkglobal.melon.com/main/index.htm?langCd=EN');

  const startedAt = Date.now();
  const { session, profile } = createIphone15Session(options.profileIndex || 1, {
    headers: {
      'accept-language': 'en-US,en;q=0.9',
    },
  });

  try {
    const response = await session.get(targetUrl, { followRedirects: true });
    const latencyMs = Date.now() - startedAt;
    const html = await response.text();
    const status = response.status;

    const $ = cheerio.load(html);
    const pageTitle =
      $('title').first().text().trim() ||
      $('meta[property="og:title"]').attr('content') ||
      'Melon Ticket Global';

    const hasBookSignal = /booking|reservation|schedule|perf|ticket|melon/i.test(html);
    const hasSoldOut = /sold out|매진|booking closed/i.test(html);
    const detectedStockStatus =
      status === 200 && hasBookSignal && !hasSoldOut
        ? 'IN_STOCK'
        : status === 200
        ? 'LOW_STOCK'
        : 'OUT_OF_STOCK';

    const cacheKey = `concert:melon:${prodId || 'global'}`;
    const prev = await cacheService.get(cacheKey);
    const restockDetected =
      Boolean(prev && prev.detectedStockStatus === 'OUT_OF_STOCK' && detectedStockStatus !== 'OUT_OF_STOCK');

    await cacheService.set(
      cacheKey,
      { status, pageTitle, detectedStockStatus, checkedAt: new Date().toISOString() },
      120
    );

    const dbWhere = options.targetId
      ? { id: options.targetId }
      : prodId
      ? { platform: 'MELON_TICKET', spuExtId: prodId }
      : { platform: 'MELON_TICKET' };

    const updated = await prisma.scarcityTarget.updateMany({
      where: dbWhere,
      data: {
        lastHttpStatus: status,
        lastCheckedAt: new Date(),
        ...(status === 200 ? { stockStatus: detectedStockStatus } : {}),
      },
    });

    if (restockDetected) {
      const target = await prisma.scarcityTarget.findFirst({ where: dbWhere });
      if (target) {
        await prisma.dropAlertLog.create({
          data: {
            targetId: target.id,
            alertType: 'RESTOCK',
            channel: 'PUSH',
            title: `🎫 Melon Ticket Restock: ${target.name}`,
            message: `Phát hiện vé mở bán / hoàn vé trên Melon Ticket Global (${targetUrl}).`,
            checkoutUrl: targetUrl,
            status: 'SENT',
            payload: { prodId, detectedStockStatus },
          },
        });
      }
    }

    return {
      success: status >= 200 && status < 400,
      platform: 'MELON_TICKET',
      countryCode: 'US',
      prodId,
      httpStatus: status,
      usedProtocol: response.usedProtocol || 'HTTP/2.0',
      tlsProfile: profile.name,
      latencyMs,
      eventUrl: targetUrl,
      pageTitle,
      detectedStockStatus,
      restockDetected,
      syncedTargetsCount: updated.count,
      payloadBytes: html.length,
      checkedAt: new Date().toISOString(),
    };
  } finally {
    await session.close();
  }
}

async function scanAllConcerts() {
  const [ticketboxResult, melonResult] = await Promise.all([
    scanTicketboxEvent().catch((err) => ({
      success: false,
      platform: 'TICKETBOX',
      error: err.message,
    })),
    scanMelonTicketEvent().catch((err) => ({
      success: false,
      platform: 'MELON_TICKET',
      error: err.message,
    })),
  ]);

  const concerts = await listConcertTickets({ currency: 'USD' });

  return {
    success: Boolean(ticketboxResult.success || melonResult.success),
    scannedAt: new Date().toISOString(),
    monitors: {
      ticketboxVN: ticketboxResult,
      melonGlobal: melonResult,
    },
    totalConcertsInDb: concerts.length,
    concerts,
  };
}

module.exports = {
  ensureInternationalConcerts,
  listConcertTickets,
  scanTicketboxEvent,
  scanMelonTicketEvent,
  scanAllConcerts,
};
