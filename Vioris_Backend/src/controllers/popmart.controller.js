const {
  scrapePopmartProduct,
  scrapePopmartUsAndUk,
  verifyIphone15Fingerprint,
  PopmartSet,
} = require('../services/popmartScraper.service');
const {
  scanShopifySite,
  scanPopmartUsUkInventory,
} = require('../services/shopifyMonitor.service');
const prisma = require('../config/prisma');

/**
 * GET or POST /api/v1/popmart/scrape
 * Scrape a PopMart US or UK product / Pop-Now blindbox set using Safari iPhone 15 TLS spoofing
 */
async function scrapePopmartHandler(req, res) {
  try {
    const url = req.body?.url || req.query?.url;
    const setId = req.body?.setId || req.query?.setId || PopmartSet.EXCITING_MACARON;
    const region = req.body?.region || req.query?.region || 'US';
    const profileIndex = Number(req.body?.profileIndex || req.query?.profileIndex || 0);

    if (String(region).toUpperCase() === 'ALL') {
      const both = await scrapePopmartUsAndUk({
        setId,
        useCache: req.query?.cache === 'true',
      });
      return res.status(200).json(both);
    }

    const result = await scrapePopmartProduct({
      url,
      setId,
      region,
      profileIndex,
      useCache: req.query?.cache === 'true',
    });

    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}

/**
 * POST /api/v1/popmart/shopify/scan
 * Scan PopMart US (popmart.com/us), PopMart UK (popmart.com/gb), and optional Shopify stores
 */
async function scanShopifyAndPopmartHandler(req, res) {
  try {
    const { regions, setIds, shopifySites, site, keywords, currency, useCache } = req.body || {};

    if (site && !regions && !shopifySites) {
      const single = await scanShopifySite(site, { keywords, currency });
      return res.status(200).json(single);
    }

    const result = await scanPopmartUsUkInventory({
      regions,
      setIds,
      shopifySites: shopifySites || (site ? [site] : []),
      keywords,
      currency,
      useCache,
    });

    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}

/**
 * GET /api/v1/popmart/fingerprint
 * Verify Safari iPhone 15 TLS JA4 and Akamai HTTP/2 fingerprint
 */
async function checkFingerprintHandler(req, res) {
  try {
    const result = await verifyIphone15Fingerprint();
    return res.status(200).json({
      success: true,
      fingerprint: result,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}

/**
 * GET /api/v1/popmart/targets
 * List tracked ScarcityTargets in PostgreSQL (supports ?countryCode=US|UK|VN&platform=...)
 */
async function listScarcityTargetsHandler(req, res) {
  try {
    const where = {};
    if (req.query?.countryCode) {
      where.countryCode = String(req.query.countryCode).toUpperCase();
    }
    if (req.query?.platform) {
      where.platform = String(req.query.platform).toUpperCase();
    }
    if (req.query?.category) {
      where.category = String(req.query.category);
    }

    const targets = await prisma.scarcityTarget.findMany({
      where,
      include: {
        smartQueues: {
          orderBy: { priorityScore: 'desc' },
          take: 5,
        },
        dropAlertLogs: {
          orderBy: { detectedAt: 'desc' },
          take: 5,
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    return res.status(200).json({
      success: true,
      count: targets.length,
      targets,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}

module.exports = {
  scrapePopmartHandler,
  scanShopifyAndPopmartHandler,
  checkFingerprintHandler,
  listScarcityTargetsHandler,
};
