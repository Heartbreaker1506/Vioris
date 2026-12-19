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
const { getTlsRotationStats } = require('../services/tlsRotation.service');
const {
  computeRoiMetrics,
  syncResalePricesAndRoi,
} = require('../services/resaleMonitor.service');
const cacheService = require('../config/redis');
const prisma = require('../config/prisma');
const { sendControllerError } = require('../middleware/error.middleware');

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
    return sendControllerError(res, err, 'PopMart scrape failed');
  }
}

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
    return sendControllerError(res, err, 'Shopify & PopMart scan failed');
  }
}

async function checkFingerprintHandler(req, res) {
  try {
    const result = await verifyIphone15Fingerprint();
    return res.status(200).json({
      success: true,
      fingerprint: result,
      tlsRotation: getTlsRotationStats(),
    });
  } catch (err) {
    return sendControllerError(res, err, 'Fingerprint check failed');
  }
}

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

    const enrichedTargets = targets.map((t) => {
      const retailVnd = t.retailPriceVnd ? Number(t.retailPriceVnd) : null;
      const resaleVnd = t.resaleRefVnd ? Number(t.resaleRefVnd) : null;
      const { profitVnd, roiPercent } = computeRoiMetrics(retailVnd, resaleVnd);
      return {
        ...t,
        profitVnd,
        roiPercent,
      };
    });

    return res.status(200).json({
      success: true,
      count: enrichedTargets.length,
      targets: enrichedTargets,
    });
  } catch (err) {
    return sendControllerError(res, err, 'Failed to load targets');
  }
}

async function scanResaleStatsHandler(req, res) {
  try {
    const result = await syncResalePricesAndRoi(req.body || {});
    return res.status(200).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'Resale scan failed');
  }
}

async function getResaleStatsHandler(req, res) {
  try {
    const cached = await cacheService.get('resale:last_sync');
    return res.status(200).json({
      success: true,
      lastSync: cached || null,
    });
  } catch (err) {
    return sendControllerError(res, err, 'Failed to read resale stats');
  }
}

module.exports = {
  scrapePopmartHandler,
  scanShopifyAndPopmartHandler,
  checkFingerprintHandler,
  listScarcityTargetsHandler,
  scanResaleStatsHandler,
  getResaleStatsHandler,
};
