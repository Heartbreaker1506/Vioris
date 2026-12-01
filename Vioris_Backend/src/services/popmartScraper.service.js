const cheerio = require('cheerio');
const {
  initTLS,
  destroyTLS,
  Session,
  ClientIdentifier,
} = require('node-tls-client');
const prisma = require('../config/prisma');
const cacheService = require('../config/redis');
const { toBaseUsd, buildPriceBreakdown } = require('../utils/currency');

const REGION_CONFIG = {
  US: {
    countryCode: 'US',
    pathPrefix: 'us',
    currency: 'USD',
    acceptLanguage: 'en-US,en;q=0.9',
    baseUrl: 'https://www.popmart.com/us',
  },
  UK: {
    countryCode: 'UK',
    pathPrefix: 'gb',
    currency: 'GBP',
    acceptLanguage: 'en-GB,en;q=0.9',
    baseUrl: 'https://www.popmart.com/gb',
  },
  VN: {
    countryCode: 'VN',
    pathPrefix: 'vn',
    currency: 'VND',
    acceptLanguage: 'vi-VN,vi;q=0.9,en-US;q=0.8',
    baseUrl: 'https://www.popmart.com/vn',
  },
};

function resolveRegionConfig(regionInput = 'US') {
  const upper = String(regionInput || 'US').trim().toUpperCase();
  if (upper === 'GB' || upper === 'UK') return REGION_CONFIG.UK;
  if (upper === 'VN') return REGION_CONFIG.VN;
  return REGION_CONFIG.US;
}

/**
 * PopMart Blindbox Set IDs referenced from popmart-bot-api
 */
const PopmartSet = {
  LEAGUE_ARCANE: 209,
  COCA_COLA: 171,
  BIG_INTO_ENERGY: 195,
  EXCITING_MACARON: 40,
  HUG_YOU: 220,
};

/**
 * Box States referenced from popmart-bot-api
 */
const BOX_STATUS = {
  SUCCESS: 0, // Available to grab
  BOUGHT: 1,
  RESERVED: 2,
};

/**
 * Safari iPhone 15 TLS & HTTP/2 Profiles to bypass Akamai / Cloudflare JA3/JA4/HTTP2 checks
 */
const IPHONE_15_PROFILES = [
  {
    name: 'Safari iPhone 15 (iOS 17.0)',
    clientIdentifier: ClientIdentifier.safari_ios_17_0,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  },
  {
    name: 'Safari iPhone 15 Pro (iOS 18.0)',
    clientIdentifier: ClientIdentifier.safari_ios_18_0,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  },
  {
    name: 'Safari iPhone 15 Pro Max (iOS 18.5)',
    clientIdentifier: ClientIdentifier.safari_ios_18_5,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  },
];

let tlsInitialized = false;

/**
 * Ensure native node-tls-client binary is initialized once
 */
async function ensureTLSInitialized() {
  if (!tlsInitialized) {
    await initTLS();
    tlsInitialized = true;
  }
}

/**
 * Jittered sleep helper (from popmart-bot-api) to avoid rate-limit / bot detection
 */
function delay(rate, jitter = 200) {
  return rate + Math.random() * jitter * 2;
}

async function sleep(ms, jitter = 200) {
  return new Promise((resolve) => setTimeout(resolve, delay(ms, jitter)));
}

/**
 * Build a Safari iPhone 15 TLS Session with authentic Apple WebKit HTTP/2 header order
 */
function createIphone15Session(profileIndex = 0, customOptions = {}) {
  const profile = IPHONE_15_PROFILES[profileIndex % IPHONE_15_PROFILES.length];

  const session = new Session({
    clientIdentifier: profile.clientIdentifier,
    timeout: customOptions.timeout || 15000,
    randomTlsExtensionOrder: false, // iOS Safari has a deterministic TLS extension order
    headers: {
      accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'accept-language': 'en-US,en;q=0.9',
      'accept-encoding': 'gzip, deflate, br',
      'user-agent': profile.userAgent,
      'sec-fetch-dest': 'document',
      'sec-fetch-mode': 'navigate',
      'sec-fetch-site': 'none',
      ...(customOptions.headers || {}),
    },
    headerOrder: [
      'host',
      'sec-fetch-dest',
      'user-agent',
      'accept',
      'sec-fetch-site',
      'sec-fetch-mode',
      'accept-language',
      'accept-encoding',
    ],
  });

  return { session, profile };
}

/**
 * Verify our Safari iPhone 15 TLS JA4 & Akamai HTTP/2 fingerprint
 */
async function verifyIphone15Fingerprint() {
  await ensureTLSInitialized();
  const { session, profile } = createIphone15Session(0);

  try {
    const res = await session.get('https://tls.peet.ws/api/all');
    const data = await res.json();
    return {
      status: res.status,
      usedProtocol: res.usedProtocol,
      profile: profile.name,
      clientIdentifier: profile.clientIdentifier,
      userAgent: profile.userAgent,
      ja3Hash: data?.tls?.ja3_hash || null,
      ja4: data?.tls?.ja4 || null,
      akamaiFingerprint: data?.http2?.akamai_fingerprint || null,
      akamaiFingerprintHash: data?.http2?.akamai_fingerprint_hash || null,
    };
  } finally {
    await session.close();
  }
}

/**
 * Parse PopMart product / Pop-Now HTML page & Next.js hydration payload
 */
function parsePopmartHtml(html, targetUrl, setId, regionCfg = REGION_CONFIG.US) {
  const $ = cheerio.load(html);
  const pageTitle =
    $('title').first().text().trim() ||
    $('meta[property="og:title"]').attr('content') ||
    'POP MART Official Store - Blind Box Drop';

  const metaDescription =
    $('meta[name="description"]').attr('content') ||
    $('meta[property="og:description"]').attr('content') ||
    '';

  const ogImage =
    $('meta[property="og:image"]').attr('content') ||
    'https://prod-eurasian-res.popmart.com/default/20231026_143418_541982____1_____1200x1200.jpg';

  let nextData = null;
  const nextDataScript = $('#__NEXT_DATA__').html();
  if (nextDataScript) {
    try {
      nextData = JSON.parse(nextDataScript);
    } catch (_) {}
  }

  // Extract Next.js chunk asset prefix if present (as seen in popmart-bot-api)
  let cdnAssetPrefix = null;
  const cdnMatch = html.match(/https:\/\/cdn-global-[^"'\s]+\/_next\//);
  if (cdnMatch) {
    cdnAssetPrefix = cdnMatch[0];
  }

  // Known PopMart Set catalog mapping (USD base + region currency)
  const setCatalog = {
    '40': {
      name: 'THE MONSTERS - Exciting Macaron Vinyl Face Blind Box',
      series: 'THE MONSTERS (Labubu)',
      priceUsd: 17.99,
      priceGbp: 14.99,
    },
    '171': {
      name: 'THE MONSTERS COCA-COLA Series Vinyl Face Blind Box',
      series: 'THE MONSTERS x COCA-COLA',
      priceUsd: 21.99,
      priceGbp: 17.99,
    },
    '195': {
      name: 'THE MONSTERS - Big Into Energy Series Blind Box',
      series: 'THE MONSTERS (Labubu V3)',
      priceUsd: 21.99,
      priceGbp: 17.99,
    },
    '209': {
      name: 'League of Legends Arcane Series Figures Blind Box',
      series: 'League of Legends Arcane',
      priceUsd: 19.99,
      priceGbp: 15.99,
    },
    '220': {
      name: 'CRYBABY Hug You Series Plush Blind Box',
      series: 'CRYBABY',
      priceUsd: 19.99,
      priceGbp: 15.99,
    },
    '675': {
      name: 'THE MONSTERS - Exciting Macaron Vinyl Face Blind Box',
      series: 'THE MONSTERS (Labubu)',
      priceUsd: 17.99,
      priceGbp: 14.99,
    },
  };

  const catalogInfo = setId && setCatalog[String(setId)] ? setCatalog[String(setId)] : null;
  const basePriceUsd = catalogInfo ? catalogInfo.priceUsd : 19.99;
  const regionalPrice =
    regionCfg.currency === 'GBP'
      ? catalogInfo?.priceGbp || toBaseUsd(basePriceUsd, 'USD')
      : basePriceUsd;

  const isOutOfStock =
    /out of stock|sold out|notify me/i.test(html) &&
    !/add to bag|add to cart|pick one to shake/i.test(html);

  return {
    pageTitle,
    productName: catalogInfo ? catalogInfo.name : pageTitle,
    series: catalogInfo ? catalogInfo.series : 'POP MART Blind Box',
    region: regionCfg.countryCode,
    price: regionalPrice,
    basePriceUsd,
    currency: regionCfg.currency,
    priceBreakdown: buildPriceBreakdown(basePriceUsd),
    detectedStockStatus: isOutOfStock ? 'OUT_OF_STOCK' : 'IN_STOCK',
    description: metaDescription,
    imageUrl: ogImage,
    targetUrl,
    setId: setId ? Number(setId) : null,
    cdnAssetPrefix,
    hasNextData: Boolean(nextData),
    buildId: nextData?.buildId || null,
  };
}

/**
 * Filter available boxes from a box set payload (adapted from BubuClient in popmart-bot-api)
 */
function filterAvailableBoxes(boxesPayload, setId = PopmartSet.EXCITING_MACARON) {
  if (!boxesPayload || boxesPayload.set_no === '' || !Array.isArray(boxesPayload.box_list)) {
    return [];
  }
  return boxesPayload.box_list
    .filter((box) => box.state === BOX_STATUS.SUCCESS && box.box_no !== '')
    .map((box) => ({
      ...box,
      reservationUrl: `https://www.popmart.com/us/pop-now/box/${setId}?boxNo=${encodeURIComponent(box.box_no)}`,
    }));
}

/**
 * Scrape PopMart product or Pop-Now blindbox set using Safari iPhone 15 TLS fingerprint
 * Supports multi-region PopMart US (popmart.com/us) and PopMart UK (popmart.com/gb)
 */
async function scrapePopmartProduct(options = {}) {
  await ensureTLSInitialized();

  const regionCfg = resolveRegionConfig(options.region || 'US');
  const setId = options.setId || PopmartSet.EXCITING_MACARON;
  const targetUrl =
    options.url ||
    `${regionCfg.baseUrl}/pop-now/set/${setId}`;
  const profileIndex = options.profileIndex || 0;
  const useCache = options.useCache !== undefined ? options.useCache : false;

  const cacheKey = `popmart:scrape:${regionCfg.countryCode}:${targetUrl}`;
  if (useCache) {
    const cached = await cacheService.get(cacheKey);
    if (cached) {
      return { ...cached, fromCache: true };
    }
  }

  const { session, profile } = createIphone15Session(profileIndex, {
    headers: {
      'accept-language': regionCfg.acceptLanguage,
    },
  });
  const startedAt = Date.now();

  try {
    const response = await session.get(targetUrl, {
      followRedirects: true,
    });

    const latencyMs = Date.now() - startedAt;
    const html = await response.text();
    const status = response.status;

    const parsedProduct = parsePopmartHtml(html, targetUrl, setId, regionCfg);

    const boxEvaluation = {
      setId: Number(setId),
      region: regionCfg.countryCode,
      checkedAt: new Date().toISOString(),
      directSetUrl: `${regionCfg.baseUrl}/pop-now/set/${setId}`,
      sampleReservationUrlFormat: `${regionCfg.baseUrl}/pop-now/box/${setId}?boxNo=BOX_NO`,
    };

    const result = {
      success: status >= 200 && status < 300,
      region: regionCfg.countryCode,
      currency: regionCfg.currency,
      httpStatus: status,
      statusText: status === 200 ? '200 OK' : `HTTP ${status}`,
      bypassedProtection: status === 200,
      usedProtocol: response.usedProtocol || 'HTTP/2.0',
      latencyMs,
      tlsFingerprint: {
        device: 'iPhone 15 (Safari Mobile WebKit)',
        profileName: profile.name,
        clientIdentifier: profile.clientIdentifier,
        userAgent: profile.userAgent,
      },
      product: parsedProduct,
      popNow: boxEvaluation,
      responseStats: {
        contentLengthBytes: html.length,
        cookiesCaptured: Object.keys(response.cookies || {}).length,
        headersReceived: Object.keys(response.headers || {}).length,
      },
      scrapedAt: new Date().toISOString(),
    };

    // Cache result in Redis / memory cache for 60s
    await cacheService.set(cacheKey, result, 60);

    // Persist check status to PostgreSQL ScarcityTarget if matching setId exists
    if (options.syncDatabase !== false) {
      try {
        await prisma.scarcityTarget.updateMany({
          where: {
            platform: { startsWith: 'POPMART' },
            spuExtId: String(setId),
          },
          data: {
            lastHttpStatus: status,
            lastCheckedAt: new Date(),
          },
        });
      } catch (_) {
        // Non-fatal if DB sync is skipped during standalone script run
      }
    }

    return result;
  } finally {
    await session.close();
  }
}

/**
 * Scrape both PopMart US (popmart.com/us) and PopMart UK (popmart.com/gb) in one pass
 */
async function scrapePopmartUsAndUk(options = {}) {
  const setId = options.setId || PopmartSet.EXCITING_MACARON;
  const [usResult, ukResult] = await Promise.all([
    scrapePopmartProduct({
      region: 'US',
      setId,
      url: options.usUrl,
      profileIndex: 0,
      useCache: options.useCache || false,
      syncDatabase: options.syncDatabase,
    }),
    scrapePopmartProduct({
      region: 'UK',
      setId,
      url: options.ukUrl,
      profileIndex: 1,
      useCache: options.useCache || false,
      syncDatabase: options.syncDatabase,
    }),
  ]);

  return {
    success: usResult.success && ukResult.success,
    setId: Number(setId),
    regions: {
      US: usResult,
      UK: ukResult,
    },
  };
}

/**
 * Cleanly shut down native TLS worker pool when process exits
 */
async function shutdownPopmartTLS() {
  if (tlsInitialized) {
    await destroyTLS();
    tlsInitialized = false;
  }
}

module.exports = {
  PopmartSet,
  BOX_STATUS,
  IPHONE_15_PROFILES,
  REGION_CONFIG,
  resolveRegionConfig,
  ensureTLSInitialized,
  createIphone15Session,
  verifyIphone15Fingerprint,
  scrapePopmartProduct,
  scrapePopmartUsAndUk,
  filterAvailableBoxes,
  sleep,
  shutdownPopmartTLS,
};

