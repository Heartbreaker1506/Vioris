const express = require('express');
const {
  scrapePopmartHandler,
  scanShopifyAndPopmartHandler,
  checkFingerprintHandler,
  listScarcityTargetsHandler,
  scanResaleStatsHandler,
  getResaleStatsHandler,
} = require('../controllers/popmart.controller');
const { requireAuth } = require('../middleware/auth.middleware');
const { scraperActionLimiter } = require('../middleware/rateLimit.middleware');

const router = express.Router();

router.get('/targets', listScarcityTargetsHandler);
router.get('/resale-stats', getResaleStatsHandler);
router.get('/fingerprint', scraperActionLimiter, checkFingerprintHandler);

router.get('/scrape', requireAuth, scraperActionLimiter, scrapePopmartHandler);
router.post('/scrape', requireAuth, scraperActionLimiter, scrapePopmartHandler);
router.post('/shopify/scan', requireAuth, scraperActionLimiter, scanShopifyAndPopmartHandler);
router.post('/resale/scan', requireAuth, scraperActionLimiter, scanResaleStatsHandler);

module.exports = router;
