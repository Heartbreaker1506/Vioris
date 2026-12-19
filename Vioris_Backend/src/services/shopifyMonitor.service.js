const EventEmitter = require('events');
const cheerio = require('cheerio');
const prisma = require('../config/prisma');
const cacheService = require('../config/redis');
const { toBaseUsd } = require('../utils/currency');
const {
  ensureTLSInitialized,
  scrapePopmartProduct,
  PopmartSet,
} = require('./popmartScraper.service');
const { executeTlsGetWithFallback } = require('./tlsRotation.service');
const { filterAuthenticListings } = require('./watchlist.service');

/**
 * Event bus adapted from Source_mẫu/shopify-restock-monitor/src/events.js
 * Emits 'newitem', 'restock', and 'popmart_scan' events.
 */
const shopifyEvents = new EventEmitter();

function normalizeBaseSiteUrl(site) {
  let clean = String(site || '').trim();
  if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
    clean = `https://${clean}`;
  }
  return clean.replace(/\/+$/, '');
}

/**
 * Scan a Shopify storefront using node-tls-client (replacing legacy request-promise):
 * 1. Tries Shopify JSON feed (/products.json?limit=50) for variant inventory & pricing
 * 2. Falls back to Sitemap XML diffing (/sitemap.xml -> urlset lastmod) from shopify-restock-monitor
 * 3. Diffs against Redis/memory snapshot to emit 'newitem' & 'restock' events
 */
async function scanShopifySite(siteInput, options = {}) {
  await ensureTLSInitialized();
  const siteBase = normalizeBaseSiteUrl(siteInput);
  const currencyHint = String(options.currency || 'USD').toUpperCase();
  const keywords = Array.isArray(options.keywords)
    ? options.keywords.map((k) => String(k).toLowerCase())
    : [];

  const startedAt = Date.now();
  // 1. Try Shopify /products.json first using TLS fallback rotation
  const productsUrl = `${siteBase}/products.json?limit=50`;
  const prodRes = await executeTlsGetWithFallback(productsUrl, {
    profileIndex: options.profileIndex || 0,
    accept: 'application/json,application/xml,text/xml,text/html,*/*;q=0.8',
    timeoutMs: 12000,
  });
  const profile = prodRes.profile;
  const prodText = prodRes.bodyText || '';

  if (prodRes.status === 200 && prodText.trim().startsWith('{')) {
    const json = JSON.parse(prodText);
    const products = Array.isArray(json.products) ? json.products : [];

    const keywordFiltered = products
      .filter((p) => {
        if (keywords.length === 0) return true;
        const title = String(p.title || '').toLowerCase();
        return keywords.some((kw) => title.includes(kw));
      })
      .map((p) => {
        const variants = Array.isArray(p.variants) ? p.variants : [];
        const availableVariants = variants.filter((v) => v.available);
        const firstPrice = Number(variants[0]?.price || 0);
        return {
          id: p.id,
          handle: p.handle,
          title: p.title,
          url: `${siteBase}/products/${p.handle}`,
          updatedAt: p.updated_at,
          available: availableVariants.length > 0,
          availableVariantCount: availableVariants.length,
          totalVariants: variants.length,
          price: firstPrice,
          basePriceUsd: toBaseUsd(firstPrice, currencyHint),
          currency: currencyHint,
        };
      });

    const antiFakeResult =
      options.applyAntiFakeFilter === false
        ? { authenticItems: keywordFiltered, stats: { rejectedCount: 0 } }
        : filterAuthenticListings(keywordFiltered);
    const mappedItems = antiFakeResult.authenticItems;

    const snapshotKey = `shopify:snapshot:${siteBase}`;
    const previousMap = (await cacheService.get(snapshotKey)) || {};
    const nextMap = {};
    const newItems = [];
    const restocks = [];

    for (const item of mappedItems) {
      nextMap[item.handle] = {
        updatedAt: item.updatedAt,
        available: item.available,
      };
      const prev = previousMap[item.handle];
      if (!prev && Object.keys(previousMap).length > 0) {
        newItems.push(item);
        shopifyEvents.emit('newitem', item);
      } else if (prev && !prev.available && item.available) {
        restocks.push(item);
        shopifyEvents.emit('restock', item);
      }
    }

    await cacheService.set(snapshotKey, nextMap, 3600);

    return {
      success: true,
      mode: 'SHOPIFY_PRODUCTS_JSON',
      site: siteBase,
      httpStatus: prodRes.status,
      tlsProfile: profile.name,
      rotatedTlsProfile: prodRes.rotated,
      usedProtocol: prodRes.usedProtocol || 'HTTP/2.0',
      latencyMs: Date.now() - startedAt,
      totalProducts: mappedItems.length,
      rejectedFakeCount: antiFakeResult.stats.rejectedCount,
      inStockCount: mappedItems.filter((i) => i.available).length,
      newItems,
      restocks,
      sampleProducts: mappedItems.slice(0, 10),
    };
  }

  // 2. Fallback to Sitemap XML diffing (Source_mẫu/shopify-restock-monitor/src/monitor.js)
  const sitemapIndexUrl = `${siteBase}/sitemap.xml`;
  const indexRes = await executeTlsGetWithFallback(sitemapIndexUrl, {
    profileIndex: options.profileIndex || 0,
    accept: 'application/xml,text/xml,text/html,*/*;q=0.8',
    timeoutMs: 12000,
  });
  const indexXml = indexRes.bodyText || '';
  const $idx = cheerio.load(indexXml, { xmlMode: true });
  const locs = $idx('loc')
    .map((_, el) => $idx(el).text().trim())
    .get();

  const productSitemapUrl =
    locs.find((u) => u.includes('product')) || locs[0] || sitemapIndexUrl;

  let sitemapEntries = [];
  let finalStatus = indexRes.status;

  if (productSitemapUrl !== sitemapIndexUrl) {
    const childRes = await executeTlsGetWithFallback(productSitemapUrl, {
      profileIndex: options.profileIndex || 0,
      accept: 'application/xml,text/xml,text/html,*/*;q=0.8',
      timeoutMs: 12000,
    });
    finalStatus = childRes.status;
    const childXml = childRes.bodyText || '';
    const $child = cheerio.load(childXml, { xmlMode: true });
    $child('urlset url').each((_, el) => {
      const url = $child(el).children('loc').text().trim();
      const lastmod = $child(el).children('lastmod').text().trim();
      const title =
        $child(el).find('image\\:title, title').first().text().trim() ||
        'Title Missing';
      if (url) {
        sitemapEntries.push({ url, title, lastmod });
      }
    });
  } else {
    $idx('urlset url').each((_, el) => {
      const url = $idx(el).children('loc').text().trim();
      const lastmod = $idx(el).children('lastmod').text().trim();
      if (url) {
        sitemapEntries.push({ url, title: url.split('/').pop(), lastmod });
      }
    });
  }

  if (keywords.length > 0) {
    sitemapEntries = sitemapEntries.filter((entry) =>
      keywords.some(
        (kw) =>
          entry.url.toLowerCase().includes(kw) ||
          entry.title.toLowerCase().includes(kw)
      )
    );
  }

  const antiFakeSitemap = filterAuthenticListings(sitemapEntries);
  sitemapEntries = antiFakeSitemap.authenticItems;

  const sitemapKey = `shopify:sitemap:${siteBase}`;
  const prevSitemap = (await cacheService.get(sitemapKey)) || {};
  const nextSitemap = {};
  const newItems = [];
  const restocks = [];

  for (const entry of sitemapEntries.slice(0, 500)) {
    nextSitemap[entry.url] = entry.lastmod;
    if (!prevSitemap[entry.url] && Object.keys(prevSitemap).length > 0) {
      newItems.push(entry);
      shopifyEvents.emit('newitem', entry);
    } else if (
      prevSitemap[entry.url] &&
      entry.lastmod &&
      prevSitemap[entry.url] !== entry.lastmod
    ) {
      restocks.push(entry);
      shopifyEvents.emit('restock', entry);
    }
  }

  await cacheService.set(sitemapKey, nextSitemap, 3600);

  return {
    success: finalStatus >= 200 && finalStatus < 400,
    mode: 'SHOPIFY_SITEMAP_XML',
    site: siteBase,
    sitemapUrl: productSitemapUrl,
    httpStatus: finalStatus,
    tlsProfile: indexRes.profile.name,
    rotatedTlsProfile: indexRes.rotated,
    usedProtocol: indexRes.usedProtocol || 'HTTP/2.0',
    latencyMs: Date.now() - startedAt,
    totalEntries: sitemapEntries.length,
    rejectedFakeCount: antiFakeSitemap.stats.rejectedCount,
    newItems,
    restocks,
    sampleEntries: sitemapEntries.slice(0, 10),
  };
}

/**
 * Scan PopMart US (popmart.com/us) & PopMart UK (popmart.com/gb) stores
 * plus any requested Shopify sites, and persist restock alerts to PostgreSQL.
 */
async function scanPopmartUsUkInventory(options = {}) {
  const regions = Array.isArray(options.regions) && options.regions.length > 0
    ? options.regions
    : ['US', 'UK'];
  const setIds = Array.isArray(options.setIds) && options.setIds.length > 0
    ? options.setIds
    : [PopmartSet.EXCITING_MACARON, PopmartSet.BIG_INTO_ENERGY];
  const shopifySites = Array.isArray(options.shopifySites)
    ? options.shopifySites
    : [];

  const popmartResults = [];
  for (const region of regions) {
    for (const setId of setIds) {
      const scan = await scrapePopmartProduct({
        region,
        setId,
        useCache: Boolean(options.useCache),
        syncDatabase: true,
      });

      popmartResults.push(scan);
      shopifyEvents.emit('popmart_scan', scan);

      if (scan.success && scan.product?.detectedStockStatus === 'IN_STOCK') {
        try {
          const matchingTarget = await prisma.scarcityTarget.findFirst({
            where: {
              platform: { startsWith: 'POPMART' },
              spuExtId: String(setId),
            },
          });
          if (matchingTarget) {
            await prisma.scarcityTarget.update({
              where: { id: matchingTarget.id },
              data: {
                lastHttpStatus: scan.httpStatus,
                lastCheckedAt: new Date(),
                lastRestockAt: new Date(),
              },
            });
          }
        } catch (_) { }
      }
    }
  }

  const shopifyResults = [];
  for (const site of shopifySites) {
    try {
      const res = await scanShopifySite(site, {
        keywords: options.keywords || ['labubu', 'pop mart', 'crybaby', 'skullpanda'],
        currency: options.currency || 'USD',
      });
      shopifyResults.push(res);
    } catch (err) {
      shopifyResults.push({
        success: false,
        site,
        error: err.message,
      });
    }
  }

  return {
    success: popmartResults.every((r) => r.httpStatus === 200),
    scannedAt: new Date().toISOString(),
    popmartUsUkCount: popmartResults.length,
    popmartResults,
    shopifySiteCount: shopifyResults.length,
    shopifyResults,
  };
}

module.exports = {
  shopifyEvents,
  scanShopifySite,
  scanPopmartUsUkInventory,
};

