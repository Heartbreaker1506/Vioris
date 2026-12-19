const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');
const prisma = require('../config/prisma');
const cacheService = require('../config/redis');
const { executeTlsGetWithFallback } = require('./tlsRotation.service');
const {
  loadWatchlist,
  filterAuthenticListings,
} = require('./watchlist.service');

/**
 * Optional drop-in adapters from Source_mẫu (`shopee-scraper`, `tiktok-shop-scraper`)
 */
function resolveExternalScraperModule(folderName) {
  const candidates = [
    path.resolve(__dirname, '../../../Source_mẫu', folderName, 'index.js'),
    path.resolve(__dirname, '../../external_repos', folderName, 'index.js'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try {
        return require(p);
      } catch (_) {
        return null;
      }
    }
  }
  return null;
}

function computeRoiMetrics(retailPriceVnd, resaleRefVnd) {
  const retail = Number(retailPriceVnd || 0);
  const resale = Number(resaleRefVnd || 0);
  if (!Number.isFinite(retail) || retail <= 0 || !Number.isFinite(resale) || resale <= 0) {
    return {
      profitVnd: null,
      roiPercent: 0,
    };
  }
  const profitVnd = Math.round(resale - retail);
  const roiPercent = Math.round(((resale - retail) / retail) * 1000) / 10;
  return { profitVnd, roiPercent };
}

function computeMedianVnd(values = []) {
  const sorted = values
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  let pool = sorted;
  if (sorted.length >= 5) {
    const trim = Math.floor(sorted.length * 0.1);
    pool = sorted.slice(trim, sorted.length - trim);
  }
  const mid = Math.floor(pool.length / 2);
  if (pool.length % 2 === 1) return Math.round(pool[mid]);
  return Math.round((pool[mid - 1] + pool[mid]) / 2);
}

function isChallengeOrBlockedHtml(status, text = '') {
  if (status === 403 || status === 429 || status === 418) return true;
  const lower = String(text || '').toLowerCase();
  return (
    lower.includes('verify you are human') ||
    lower.includes('security check') ||
    lower.includes('captcha') ||
    lower.includes('g-recaptcha') ||
    lower.includes('hcaptcha') ||
    lower.includes('cf-turnstile') ||
    lower.includes('traffic verify')
  );
}

/**
 * Scrape live Shopee VN search listings via shopee-scraper or public search endpoint.
 * Never bypasses CAPTCHA/anti-bot gates; reports blocked status honestly.
 */
async function scrapeShopeeResale(query, options = {}) {
  const externalAdapter = resolveExternalScraperModule('shopee-scraper');
  if (externalAdapter && typeof externalAdapter.searchItems === 'function') {
    const items = await externalAdapter.searchItems(query, options);
    return {
      source: 'SHOPEE_ADAPTER',
      query,
      blockedOrCaptcha: false,
      httpStatus: 200,
      rawListings: Array.isArray(items) ? items : [],
    };
  }

  const encoded = encodeURIComponent(String(query || '').trim());
  const url = `https://shopee.vn/api/v4/search/search_items?by=relevancy&keyword=${encoded}&limit=20&newest=0&order=desc&page_type=search&scenario=PAGE_GLOBAL_SEARCH&version=2`;

  try {
    const res = await executeTlsGetWithFallback(url, {
      profileIndex: options.profileIndex || 0,
      accept: 'application/json,text/html,*/*;q=0.8',
      acceptLanguage: 'vi-VN,vi;q=0.9,en-US;q=0.8',
      timeoutMs: Number(options.timeoutMs || 9000),
      maxFallbackRotations: 1,
      headers: {
        referer: `https://shopee.vn/search?keyword=${encoded}`,
      },
    });

    if (isChallengeOrBlockedHtml(res.status, res.bodyText)) {
      return {
        source: 'SHOPEE_VN',
        query,
        blockedOrCaptcha: true,
        httpStatus: res.status,
        rawListings: [],
      };
    }

    if (res.status === 200 && String(res.bodyText || '').trim().startsWith('{')) {
      const json = JSON.parse(res.bodyText);
      const rows = Array.isArray(json.items) ? json.items : [];
      const rawListings = rows
        .map((entry) => {
          const basic = entry.item_basic || entry;
          const rawPrice = Number(basic.price || basic.price_min || 0);
          const priceVnd = rawPrice > 10000000 ? Math.round(rawPrice / 100000) : rawPrice;
          return {
            source: 'SHOPEE_VN',
            title: basic.name || '',
            priceVnd,
            sold: Number(basic.historical_sold || 0),
            shopName: basic.shop_name || null,
            url:
              basic.shopid && basic.itemid
                ? `https://shopee.vn/product/${basic.shopid}/${basic.itemid}`
                : null,
          };
        })
        .filter((x) => x.title && x.priceVnd > 0);

      return {
        source: 'SHOPEE_VN',
        query,
        blockedOrCaptcha: false,
        httpStatus: res.status,
        rawListings,
      };
    }

    return {
      source: 'SHOPEE_VN',
      query,
      blockedOrCaptcha: res.status !== 200,
      httpStatus: res.status,
      rawListings: [],
    };
  } catch (err) {
    return {
      source: 'SHOPEE_VN',
      query,
      blockedOrCaptcha: false,
      httpStatus: null,
      error: err.message,
      rawListings: [],
    };
  }
}

/**
 * Scrape TikTok Shop US storefront search JSON using `?__loader=(region)/(route_page_name)/page`
 * (adapted from Source_mẫu/tiktok-shop-scraper/tiktok_shop/fetch.py & parsers.py).
 * Never bypasses Security Check / CAPTCHA pages; reports blocked status honestly.
 */
async function scrapeTiktokShopResale(query, options = {}) {
  const externalAdapter = resolveExternalScraperModule('tiktok-shop-scraper');
  if (externalAdapter && typeof externalAdapter.searchProducts === 'function') {
    const items = await externalAdapter.searchProducts(query, options);
    return {
      source: 'TIKTOK_SHOP_ADAPTER',
      query,
      blockedOrCaptcha: false,
      httpStatus: 200,
      rawListings: Array.isArray(items) ? items : [],
    };
  }

  const encodedQuery = encodeURIComponent(String(query || '').trim());
  const routeLoader = encodeURIComponent('(region)/(route_page_name)/page');
  const url = `https://shop.tiktok.com/us/s?q=${encodedQuery}&__loader=${routeLoader}`;
  const fxUsdVnd = Number(process.env.FX_USD_VND || 25862);

  try {
    const res = await executeTlsGetWithFallback(url, {
      profileIndex: 0,
      accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/jxl,image/avif,image/webp,*/*;q=0.8',
      acceptLanguage: 'en-US,en;q=0.9',
      timeoutMs: Number(options.timeoutMs || 10000),
      maxFallbackRotations: 1,
      headers: {
        'sec-fetch-dest': 'document',
        'sec-fetch-mode': 'navigate',
        'sec-fetch-site': 'none',
        'sec-fetch-user': '?1',
        'upgrade-insecure-requests': '1',
      },
    });

    const bodyText = String(res.bodyText || '');
    const pageTitle = bodyText.startsWith('{')
      ? ''
      : cheerio.load(bodyText)('title').first().text().trim();

    if (
      res.status === 403 ||
      res.status === 429 ||
      pageTitle.includes('Security Check') ||
      isChallengeOrBlockedHtml(res.status, bodyText)
    ) {
      return {
        source: 'TIKTOK_SHOP_US',
        query,
        blockedOrCaptcha: true,
        httpStatus: res.status,
        rawListings: [],
      };
    }

    const rawListings = [];
    if (res.status === 200 && bodyText.trim().startsWith('{')) {
      const payload = JSON.parse(bodyText);
      const components = payload?.page_config?.components_map;
      if (Array.isArray(components)) {
        const searchFeed =
          components.find((c) => c?.component_name === 'feed_list_search_word')
            ?.component_data || {};
        const products = Array.isArray(searchFeed.products) ? searchFeed.products : [];
        for (const row of products) {
          const title = String(row?.title || '').trim();
          const saleUsd = Number(row?.product_price_info?.sale_price_decimal || 0);
          if (!title || !Number.isFinite(saleUsd) || saleUsd <= 0) continue;
          const slug = row?.seo_url?.slug || 'x';
          rawListings.push({
            source: 'TIKTOK_SHOP_US',
            productId: row.product_id || null,
            title,
            priceUsd: saleUsd,
            priceVnd: Math.round(saleUsd * fxUsdVnd),
            soldCount: Number(row?.sold_info?.sold_count || 0),
            url:
              row?.seo_url?.canonical_url ||
              `https://shop.tiktok.com/us/pdp/${encodeURIComponent(slug)}/${row.product_id}`,
          });
        }
      }
    }

    return {
      source: 'TIKTOK_SHOP_US',
      query,
      blockedOrCaptcha: res.status === 200 && !bodyText.trim().startsWith('{'),
      httpStatus: res.status,
      rawListings,
    };
  } catch (err) {
    return {
      source: 'TIKTOK_SHOP_US',
      query,
      blockedOrCaptcha: false,
      httpStatus: null,
      error: err.message,
      rawListings: [],
    };
  }
}

function evaluateResaleListings({
  rawListings = [],
  retailPriceVnd = 0,
  currentResaleRefVnd = null,
}) {
  const filtered = filterAuthenticListings(rawListings, { retailPriceVnd });
  const authenticPrices = filtered.authenticItems
    .map((x) => Number(x.priceVnd))
    .filter((v) => Number.isFinite(v) && v > 0);

  const liveMedianVnd = authenticPrices.length >= 2 ? computeMedianVnd(authenticPrices) : null;
  const effectiveResaleVnd = liveMedianVnd || currentResaleRefVnd || null;
  const { profitVnd, roiPercent } = computeRoiMetrics(retailPriceVnd, effectiveResaleVnd);

  return {
    usedLiveMarketMedian: Boolean(liveMedianVnd),
    resaleRefVnd: effectiveResaleVnd,
    profitVnd,
    roiPercent,
    authenticCount: filtered.stats.authenticCount,
    rejectedFakeCount: filtered.stats.rejectedCount,
    rejectedSamples: filtered.rejectedItems.slice(0, 5),
  };
}

/**
 * Cron task updating Resale & ROI% in ScarcityTarget table
 */
async function syncResalePricesAndRoi(options = {}) {
  const watchlist = loadWatchlist();
  const limit = Math.max(1, Math.min(15, Number(options.limit || 5)));

  const targets = await prisma.scarcityTarget.findMany({
    where: {
      isActive: true,
      retailPriceVnd: { not: null },
      ...(options.skuId ? { skuId: String(options.skuId) } : {}),
    },
    orderBy: [{ lastCheckedAt: 'asc' }, { createdAt: 'asc' }],
    take: limit,
  });

  const configuredQueries = new Map(
    (watchlist.resaleQueries || []).map((r) => [String(r.skuId || ''), String(r.query || '')])
  );

  const results = [];
  let updatedCount = 0;

  for (const target of targets) {
    const query = configuredQueries.get(target.skuId) || target.name;
    const retailVnd = Number(target.retailPriceVnd || 0);
    const existingResaleVnd = target.resaleRefVnd ? Number(target.resaleRefVnd) : null;

    let rawListings = [];
    let shopeeRes = null;
    let tiktokRes = null;

    if (options.dryRun || options.sampleOverrides?.[target.skuId]) {
      rawListings = options.sampleOverrides?.[target.skuId] || [];
    } else {
      [shopeeRes, tiktokRes] = await Promise.all([
        scrapeShopeeResale(query, { timeoutMs: 7500 }),
        scrapeTiktokShopResale(query, { timeoutMs: 7500 }),
      ]);
      rawListings = [
        ...(shopeeRes?.rawListings || []),
        ...(tiktokRes?.rawListings || []),
      ];
    }

    const evaluation = evaluateResaleListings({
      rawListings,
      retailPriceVnd: retailVnd,
      currentResaleRefVnd: existingResaleVnd,
    });

    const prevMeta =
      target.metadata && typeof target.metadata === 'object' ? target.metadata : {};
    const nextMeta = {
      ...prevMeta,
      resaleStats: {
        roiPercent: evaluation.roiPercent,
        profitVnd: evaluation.profitVnd,
        usedLiveMarketMedian: evaluation.usedLiveMarketMedian,
        authenticSamples: evaluation.authenticCount,
        rejectedFakeSamples: evaluation.rejectedFakeCount,
        shopeeStatus: shopeeRes?.blockedOrCaptcha
          ? 'BLOCKED_OR_CAPTCHA'
          : shopeeRes?.httpStatus || null,
        tiktokStatus: tiktokRes?.blockedOrCaptcha
          ? 'BLOCKED_OR_CAPTCHA'
          : tiktokRes?.httpStatus || null,
        updatedAt: new Date().toISOString(),
      },
    };

    const updateData = {
      metadata: nextMeta,
    };
    if (evaluation.usedLiveMarketMedian && evaluation.resaleRefVnd) {
      updateData.resaleRefVnd = evaluation.resaleRefVnd;
    }

    await prisma.scarcityTarget.update({
      where: { id: target.id },
      data: updateData,
    });
    updatedCount += 1;

    results.push({
      targetId: target.id,
      skuId: target.skuId,
      name: target.name,
      query,
      retailPriceVnd: retailVnd,
      resaleRefVnd: evaluation.resaleRefVnd,
      roiPercent: evaluation.roiPercent,
      usedLiveMarketMedian: evaluation.usedLiveMarketMedian,
      authenticSamples: evaluation.authenticCount,
      rejectedFakeSamples: evaluation.rejectedFakeCount,
      shopeeBlockedOrCaptcha: Boolean(shopeeRes?.blockedOrCaptcha),
      tiktokBlockedOrCaptcha: Boolean(tiktokRes?.blockedOrCaptcha),
    });
  }

  const summary = {
    success: true,
    checkedAt: new Date().toISOString(),
    scannedTargets: targets.length,
    updatedTargets: updatedCount,
    watchlistSource: watchlist.sourceType,
    results,
  };

  await cacheService.set('resale:last_sync', summary, 1800);
  return summary;
}

module.exports = {
  computeRoiMetrics,
  computeMedianVnd,
  scrapeShopeeResale,
  scrapeTiktokShopResale,
  evaluateResaleListings,
  syncResalePricesAndRoi,
};

