const {
  scrapePopmartProduct,
  verifyIphone15Fingerprint,
  PopmartSet,
} = require('../services/popmartScraper.service');
const prisma = require('../config/prisma');

/**
 * GET or POST /api/v1/popmart/scrape
 * Scrape a PopMart product or Pop-Now blindbox set using Safari iPhone 15 TLS spoofing
 */
async function scrapePopmartHandler(req, res) {
  try {
    const url = req.body?.url || req.query?.url;
    const setId = req.body?.setId || req.query?.setId || PopmartSet.EXCITING_MACARON;
    const profileIndex = Number(req.body?.profileIndex || req.query?.profileIndex || 0);

    const result = await scrapePopmartProduct({
      url,
      setId,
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
 * List tracked ScarcityTargets in PostgreSQL
 */
async function listScarcityTargetsHandler(req, res) {
  try {
    const targets = await prisma.scarcityTarget.findMany({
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
  checkFingerprintHandler,
  listScarcityTargetsHandler,
};

