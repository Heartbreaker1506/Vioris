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
  executeTlsGetWithFallback,
  executeTlsPostWithFallback,
} = require('./tlsRotation.service');
const { computeRoiMetrics } = require('./resaleMonitor.service');
const { emitRestockAlert } = require('./monitorEvents.service');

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
    monitorEngine: 'melon-ticket-monitor',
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
    monitorEngine: 'melon-ticket-monitor',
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
    monitorEngine: 'melon-ticket-monitor',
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
    monitorEngine: 'melon-ticket-monitor',
  },
  {
    skuId: 'TM-ERAS-WEMBLEY-UK',
    spuExtId: 'tm-uk-wembley-encore',
    name: 'Wembley Stadium Priority Floor Pass (Ticketmaster UK)',
    category: 'Concert Tickets',
    platform: 'TICKETMASTER',
    countryCode: 'UK',
    targetUrl: 'https://www.ticketmaster.co.uk/',
    imageUrl: null,
    basePriceUsd: 245.0,
    retailPriceVnd: 6336000,
    resaleRefVnd: 9400000,
    sourceChannel: 'Ticketmaster UK',
    stockStatus: 'LOW_STOCK',
    availableBoxes: 3,
    checkIntervalSec: 20,
    monitorEngine: 'ticket-crawler',
  },
  {
    skuId: 'TM-BILLIE-MSG-US',
    spuExtId: 'tm-us-msg-nyc',
    name: 'Madison Square Garden Arena Floor VIP (Ticketmaster US)',
    category: 'Concert Tickets',
    platform: 'TICKETMASTER',
    countryCode: 'US',
    targetUrl: 'https://www.ticketmaster.com/',
    imageUrl: null,
    basePriceUsd: 299.0,
    retailPriceVnd: 7732000,
    resaleRefVnd: 10950000,
    sourceChannel: 'Ticketmaster US',
    stockStatus: 'OUT_OF_STOCK',
    availableBoxes: 0,
    checkIntervalSec: 15,
    monitorEngine: 'ticket-crawler',
  },
  {
    skuId: 'AXS-COACHELLA-W1-US',
    spuExtId: 'axs-us-coachella-w1',
    name: 'Coachella Festival Weekend 1 GA + Shuttle Pass (AXS US)',
    category: 'Concert Tickets',
    platform: 'AXS',
    countryCode: 'US',
    targetUrl: 'https://www.axs.com/',
    imageUrl: null,
    basePriceUsd: 549.0,
    retailPriceVnd: 14198000,
    resaleRefVnd: 17900000,
    sourceChannel: 'AXS US',
    stockStatus: 'IN_STOCK',
    availableBoxes: 6,
    checkIntervalSec: 25,
    monitorEngine: 'ticket-crawler',
  },
  {
    skuId: 'AXS-O2-LONDON-UK',
    spuExtId: 'axs-uk-o2-priority',
    name: 'The O2 Arena London Standing Early Entry (AXS UK)',
    category: 'Concert Tickets',
    platform: 'AXS',
    countryCode: 'UK',
    targetUrl: 'https://www.axs.com/uk',
    imageUrl: null,
    basePriceUsd: 195.0,
    retailPriceVnd: 5043000,
    resaleRefVnd: 6850000,
    sourceChannel: 'AXS UK',
    stockStatus: 'LOW_STOCK',
    availableBoxes: 5,
    checkIntervalSec: 20,
    monitorEngine: 'ticket-crawler',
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
      const { monitorEngine, ...dbFields } = item;
      const created = await prisma.scarcityTarget.create({
        data: {
          ...dbFields,
          price: item.basePriceUsd,
          currency: 'USD',
          isActive: true,
          metadata: {
            monitorEngine: monitorEngine || 'concert-monitor',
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
 * List all Concert Tickets (Ticketbox VN, Melon Ticket Global, Ticketmaster US/UK, AXS UK/US)
 */
async function listConcertTickets(filters = {}) {
  await ensureInternationalConcerts();

  const where = {
    isActive: true,
    OR: [
      { platform: { in: ['TICKETBOX', 'MELON_TICKET', 'TICKETMASTER', 'AXS'] } },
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
    const retailVnd = t.retailPriceVnd ? Number(t.retailPriceVnd) : null;
    const resaleVnd = t.resaleRefVnd ? Number(t.resaleRefVnd) : null;
    const { profitVnd, roiPercent } = computeRoiMetrics(retailVnd, resaleVnd);
    return {
      ...t,
      basePriceUsd: baseUsd,
      retailPriceVnd: retailVnd,
      resaleRefVnd: resaleVnd,
      profitVnd,
      roiPercent,
      displayCurrency,
      displayPrice: fromBaseUsd(baseUsd, displayCurrency),
      priceBreakdown: buildPriceBreakdown(baseUsd),
    };
  });
}

async function emitConcertRestockIfRecovered(dbWhere, targetUrl, extraPayload = {}) {
  const target = await prisma.scarcityTarget.findFirst({ where: dbWhere });
  if (!target) return null;

  const title = `🎫 ${target.platform} Restock: ${target.name}`;
  const message = `Phát hiện vé mở bán / hoàn vé trên ${target.platform} (${targetUrl}).`;

  await prisma.dropAlertLog.create({
    data: {
      targetId: target.id,
      alertType: 'RESTOCK',
      channel: 'PUSH',
      title,
      message,
      checkoutUrl: targetUrl,
      status: 'SENT',
      payload: extraPayload,
    },
  });

  emitRestockAlert({
    skuCode: target.skuId,
    name: target.name,
    stockStatus: 'IN_STOCK',
    checkoutUrl: targetUrl,
    platform: target.platform,
    countryCode: target.countryCode,
    targetId: target.id,
    title,
    message,
  });

  return target;
}

/**
 * Scan Ticketbox VN storefront OR ticket-booking event-info JSON API
 * (adapted from Source_mẫu/ticketbox-autobuy-script/ticketbox_autobuy.js).
 */
async function scanTicketboxEvent(options = {}) {
  const startedAt = Date.now();
  const hasBookingApiIds = Boolean(options.eventId && options.bookingId);
  const targetUrl = hasBookingApiIds
    ? `https://ticketbox.vn/api/event/${encodeURIComponent(options.eventId)}/ticket-booking/${encodeURIComponent(options.bookingId)}/event-info/false`
    : options.eventUrl || 'https://ticketbox.vn/';

  const tlsRes = await executeTlsGetWithFallback(targetUrl, {
    profileIndex: options.profileIndex || 0,
    acceptLanguage: 'vi-VN,vi;q=0.9,en-US;q=0.8',
    accept: hasBookingApiIds
      ? 'application/json,text/plain,*/*'
      : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    timeoutMs: Number(options.timeoutMs || 11000),
    maxFallbackRotations: 2,
  });

  const latencyMs = Date.now() - startedAt;
  const body = tlsRes.bodyText || '';
  const status = tlsRes.status;

  let pageTitle = 'Ticketbox Vietnam Events';
  let ogImage = null;
  let detectedStockStatus = 'OUT_OF_STOCK';
  let availableTicketTypes = null;

  if (hasBookingApiIds && status === 200 && body.trim().startsWith('{')) {
    try {
      const json = JSON.parse(body);
      const ticketTypes = json?.currentShowing?.ticketTypes || json?.data?.currentShowing?.ticketTypes || [];
      const openTypes = Array.isArray(ticketTypes)
        ? ticketTypes.filter((t) => t.isAvailable && !t.isClosed)
        : [];
      availableTicketTypes = openTypes.map((t) => ({
        id: t.id,
        name: t.name || t.title,
        price: t.price,
      }));
      pageTitle = json?.title || pageTitle;
      detectedStockStatus = openTypes.length > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK';
    } catch (_) {
      detectedStockStatus = 'LOW_STOCK';
    }
  } else {
    const $ = cheerio.load(body);
    pageTitle =
      $('title').first().text().trim() ||
      $('meta[property="og:title"]').attr('content') ||
      pageTitle;
    ogImage = $('meta[property="og:image"]').attr('content') || null;
    const hasSoldOutSignal = /hết vé|sold out|ngừng bán/i.test(body);
    const hasBuySignal = /mua vé|book now|chọn vé|mua ngay|ticketbox/i.test(body);
    detectedStockStatus =
      status === 200 && hasBuySignal && !hasSoldOutSignal
        ? 'IN_STOCK'
        : status === 200
        ? 'LOW_STOCK'
        : 'OUT_OF_STOCK';
  }

  const cacheKey = `concert:ticketbox:${targetUrl}`;
  const prev = await cacheService.get(cacheKey);
  const restockDetected =
    Boolean(prev && prev.detectedStockStatus === 'OUT_OF_STOCK' && detectedStockStatus === 'IN_STOCK');

  await cacheService.set(
    cacheKey,
    { status, pageTitle, detectedStockStatus, checkedAt: new Date().toISOString() },
    120
  );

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

  if (restockDetected) {
    await emitConcertRestockIfRecovered(dbWhere, targetUrl, { eventUrl: targetUrl });
  }

  return {
    success: status >= 200 && status < 400,
    platform: 'TICKETBOX',
    countryCode: 'VN',
    httpStatus: status,
    usedProtocol: tlsRes.usedProtocol || 'HTTP/2.0',
    tlsProfile: tlsRes.profile.name,
    rotatedTlsProfile: tlsRes.rotated,
    latencyMs,
    eventUrl: targetUrl,
    pageTitle,
    ogImage,
    availableTicketTypes,
    detectedStockStatus,
    restockDetected,
    syncedTargetsCount: updated.count,
    payloadBytes: body.length,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Scan Melon Ticket Global HTML OR real-time `seatStateInfo.json?v=1` API
 * (adapted from Source_mẫu/melon-ticket-monitor/index.ts).
 */
async function scanMelonTicketEvent(options = {}) {
  await ensureInternationalConcerts();

  const prodId = options.prodId ? String(options.prodId).trim() : null;
  const scheduleNo = options.scheduleNo ? String(options.scheduleNo).trim() : null;
  const seatId = options.seatId ? String(options.seatId).trim() : null;
  const useSeatApi = Boolean(prodId && scheduleNo && seatId);

  const targetUrl =
    options.eventUrl ||
    (prodId
      ? `https://tkglobal.melon.com/performance/index.htm?langCd=EN&prodId=${encodeURIComponent(prodId)}`
      : 'https://tkglobal.melon.com/main/index.htm?langCd=EN');

  const startedAt = Date.now();
  let tlsRes;
  let detectedStockStatus = 'LOW_STOCK';
  let pageTitle = 'Melon Ticket Global';
  let chkResult = null;

  if (useSeatApi) {
    const formBody = new URLSearchParams({
      prodId,
      scheduleNo,
      seatId,
      volume: '1',
      selectedGradeVolume: '1',
    }).toString();

    tlsRes = await executeTlsPostWithFallback(
      'https://ticket.melon.com/tktapi/product/seatStateInfo.json?v=1',
      formBody,
      {
        profileIndex: options.profileIndex || 1,
        accept: 'application/json,text/plain,*/*',
        acceptLanguage: 'en-US,en;q=0.9',
        timeoutMs: Number(options.timeoutMs || 11000),
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          referer: targetUrl,
        },
      }
    );

    if (tlsRes.status === 200 && String(tlsRes.bodyText || '').trim().startsWith('{')) {
      try {
        const json = JSON.parse(tlsRes.bodyText);
        chkResult = Boolean(json.chkResult);
        detectedStockStatus = chkResult ? 'IN_STOCK' : 'OUT_OF_STOCK';
      } catch (_) {}
    }
  } else {
    tlsRes = await executeTlsGetWithFallback(targetUrl, {
      profileIndex: options.profileIndex || 1,
      acceptLanguage: 'en-US,en;q=0.9',
      timeoutMs: Number(options.timeoutMs || 11000),
      maxFallbackRotations: 2,
    });

    const html = tlsRes.bodyText || '';
    const $ = cheerio.load(html);
    pageTitle =
      $('title').first().text().trim() ||
      $('meta[property="og:title"]').attr('content') ||
      pageTitle;

    const hasBookSignal = /booking|reservation|schedule|perf|ticket|melon/i.test(html);
    const hasSoldOut = /sold out|매진|booking closed/i.test(html);
    detectedStockStatus =
      tlsRes.status === 200 && hasBookSignal && !hasSoldOut
        ? 'IN_STOCK'
        : tlsRes.status === 200
        ? 'LOW_STOCK'
        : 'OUT_OF_STOCK';
  }

  const latencyMs = Date.now() - startedAt;
  const status = tlsRes.status;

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
    await emitConcertRestockIfRecovered(dbWhere, targetUrl, { prodId, detectedStockStatus });
  }

  return {
    success: status >= 200 && status < 400,
    platform: 'MELON_TICKET',
    countryCode: 'US',
    prodId,
    chkResult,
    httpStatus: status,
    usedProtocol: tlsRes.usedProtocol || 'HTTP/2.0',
    tlsProfile: tlsRes.profile.name,
    rotatedTlsProfile: tlsRes.rotated,
    latencyMs,
    eventUrl: targetUrl,
    pageTitle,
    detectedStockStatus,
    restockDetected,
    syncedTargetsCount: updated.count,
    payloadBytes: (tlsRes.bodyText || '').length,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Scan Ticketmaster US/UK via Discovery API (if TICKETMASTER_API_KEY is set) or TLS storefront probe
 * (adapted from Source_mẫu/ticket-crawler retry & UA/TLS diversity pattern).
 */
async function scanTicketmasterEvents(options = {}) {
  await ensureInternationalConcerts();

  const region = normalizeCountryCode(options.countryCode || 'US');
  const keyword = String(options.keyword || 'concert').trim();
  const apiKey = (process.env.TICKETMASTER_API_KEY || '').trim();
  const startedAt = Date.now();

  if (apiKey) {
    const apiUrl = `https://app.ticketmaster.com/discovery/v2/events.json?apikey=${encodeURIComponent(
      apiKey
    )}&countryCode=${region === 'UK' ? 'GB' : 'US'}&keyword=${encodeURIComponent(
      keyword
    )}&size=10&sort=date,asc`;

    const tlsRes = await executeTlsGetWithFallback(apiUrl, {
      accept: 'application/json,*/*',
      timeoutMs: Number(options.timeoutMs || 10000),
      maxFallbackRotations: 1,
    });

    const events = [];
    if (tlsRes.status === 200 && String(tlsRes.bodyText || '').trim().startsWith('{')) {
      const json = JSON.parse(tlsRes.bodyText);
      const rawEvents = json?._embedded?.events || [];
      for (const ev of rawEvents) {
        const statusCode = ev?.dates?.status?.code || 'unknown';
        events.push({
          id: ev.id,
          name: ev.name,
          url: ev.url,
          statusCode,
          startDate: ev?.dates?.start?.dateTime || null,
          minPriceUsd: ev?.priceRanges?.[0]?.min ?? null,
        });
      }
    }

    const detectedStockStatus = events.some((e) => e.statusCode === 'onsale')
      ? 'IN_STOCK'
      : events.length > 0
      ? 'LOW_STOCK'
      : 'OUT_OF_STOCK';

    await prisma.scarcityTarget.updateMany({
      where: { platform: 'TICKETMASTER', countryCode: region },
      data: {
        lastHttpStatus: tlsRes.status,
        lastCheckedAt: new Date(),
        ...(tlsRes.status === 200 ? { stockStatus: detectedStockStatus } : {}),
      },
    });

    return {
      success: tlsRes.status === 200,
      mode: 'TICKETMASTER_DISCOVERY_API',
      platform: 'TICKETMASTER',
      countryCode: region,
      httpStatus: tlsRes.status,
      latencyMs: Date.now() - startedAt,
      detectedStockStatus,
      eventsCount: events.length,
      sampleEvents: events.slice(0, 5),
      checkedAt: new Date().toISOString(),
    };
  }

  const targetUrl =
    options.eventUrl ||
    (region === 'UK' ? 'https://www.ticketmaster.co.uk/' : 'https://www.ticketmaster.com/');

  const tlsRes = await executeTlsGetWithFallback(targetUrl, {
    profileIndex: options.profileIndex || 0,
    acceptLanguage: region === 'UK' ? 'en-GB,en;q=0.9' : 'en-US,en;q=0.9',
    timeoutMs: Number(options.timeoutMs || 10000),
    maxFallbackRotations: 2,
  });

  const html = tlsRes.bodyText || '';
  const $ = cheerio.load(html);
  const pageTitle = $('title').first().text().trim() || `Ticketmaster ${region}`;
  const isBlockedOrChallenge =
    tlsRes.status === 403 || /captcha|verify you are human|distil|incapsula/i.test(html);
  const hasOnsaleSignal = /ticketmaster|tickets|discover events|music|concerts/i.test(html);
  const detectedStockStatus =
    !isBlockedOrChallenge && tlsRes.status === 200 && hasOnsaleSignal
      ? 'LOW_STOCK'
      : 'OUT_OF_STOCK';

  const updated = await prisma.scarcityTarget.updateMany({
    where: { platform: 'TICKETMASTER', countryCode: region },
    data: {
      lastHttpStatus: tlsRes.status,
      lastCheckedAt: new Date(),
    },
  });

  return {
    success: tlsRes.status >= 200 && tlsRes.status < 400 && !isBlockedOrChallenge,
    mode: 'TICKETMASTER_TLS_STOREFRONT',
    platform: 'TICKETMASTER',
    countryCode: region,
    httpStatus: tlsRes.status,
    blockedOrChallenge: isBlockedOrChallenge,
    tlsProfile: tlsRes.profile.name,
    rotatedTlsProfile: tlsRes.rotated,
    latencyMs: Date.now() - startedAt,
    eventUrl: targetUrl,
    pageTitle,
    detectedStockStatus,
    syncedTargetsCount: updated.count,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Scan AXS US/UK event storefront with TLS fallback rotation
 */
async function scanAxsEvents(options = {}) {
  await ensureInternationalConcerts();

  const region = normalizeCountryCode(options.countryCode || 'UK');
  const targetUrl =
    options.eventUrl || (region === 'UK' ? 'https://www.axs.com/uk' : 'https://www.axs.com/');
  const startedAt = Date.now();

  const tlsRes = await executeTlsGetWithFallback(targetUrl, {
    profileIndex: options.profileIndex || 2,
    acceptLanguage: region === 'UK' ? 'en-GB,en;q=0.9' : 'en-US,en;q=0.9',
    timeoutMs: Number(options.timeoutMs || 10000),
    maxFallbackRotations: 2,
  });

  const html = tlsRes.bodyText || '';
  const $ = cheerio.load(html);
  const pageTitle = $('title').first().text().trim() || `AXS ${region}`;
  const isBlockedOrChallenge =
    tlsRes.status === 403 || /cf-turnstile|verify you are human|captcha|attention required/i.test(html);
  const hasTicketSignal = /axs|tickets|events|venue|festival/i.test(html);
  const detectedStockStatus =
    !isBlockedOrChallenge && tlsRes.status === 200 && hasTicketSignal
      ? 'LOW_STOCK'
      : 'OUT_OF_STOCK';

  const updated = await prisma.scarcityTarget.updateMany({
    where: { platform: 'AXS', countryCode: region },
    data: {
      lastHttpStatus: tlsRes.status,
      lastCheckedAt: new Date(),
    },
  });

  return {
    success: tlsRes.status >= 200 && tlsRes.status < 400 && !isBlockedOrChallenge,
    mode: 'AXS_TLS_STOREFRONT',
    platform: 'AXS',
    countryCode: region,
    httpStatus: tlsRes.status,
    blockedOrChallenge: isBlockedOrChallenge,
    tlsProfile: tlsRes.profile.name,
    rotatedTlsProfile: tlsRes.rotated,
    latencyMs: Date.now() - startedAt,
    eventUrl: targetUrl,
    pageTitle,
    detectedStockStatus,
    syncedTargetsCount: updated.count,
    checkedAt: new Date().toISOString(),
  };
}

async function scanAllConcerts() {
  const [ticketboxResult, melonResult, ticketmasterResult, axsResult] = await Promise.all([
    scanTicketboxEvent().catch((err) => ({
      success: false,
      platform: 'TICKETBOX',
      error: err.message,
    })),
    scanMelonTicketEvent({ prodId: '209561' }).catch((err) => ({
      success: false,
      platform: 'MELON_TICKET',
      error: err.message,
    })),
    scanTicketmasterEvents({ countryCode: 'UK' }).catch((err) => ({
      success: false,
      platform: 'TICKETMASTER',
      error: err.message,
    })),
    scanAxsEvents({ countryCode: 'UK' }).catch((err) => ({
      success: false,
      platform: 'AXS',
      error: err.message,
    })),
  ]);

  const concerts = await listConcertTickets({ currency: 'USD' });

  return {
    success: Boolean(
      ticketboxResult.success ||
        melonResult.success ||
        ticketmasterResult.success ||
        axsResult.success
    ),
    scannedAt: new Date().toISOString(),
    monitors: {
      ticketboxVN: ticketboxResult,
      melonGlobal: melonResult,
      ticketmaster: ticketmasterResult,
      axs: axsResult,
    },
    totalConcertsInDb: concerts.length,
    concerts,
  };
}

module.exports = {
  INTERNATIONAL_CONCERT_SEEDS,
  ensureInternationalConcerts,
  listConcertTickets,
  scanTicketboxEvent,
  scanMelonTicketEvent,
  scanTicketmasterEvents,
  scanAxsEvents,
  scanAllConcerts,
};
