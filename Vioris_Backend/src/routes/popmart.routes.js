const express = require('express');
const {
  scrapePopmartHandler,
  scanShopifyAndPopmartHandler,
  checkFingerprintHandler,
  listScarcityTargetsHandler,
} = require('../controllers/popmart.controller');

const router = express.Router();

router.get('/scrape', scrapePopmartHandler);
router.post('/scrape', scrapePopmartHandler);
router.post('/shopify/scan', scanShopifyAndPopmartHandler);
router.get('/fingerprint', checkFingerprintHandler);
router.get('/targets', listScarcityTargetsHandler);

module.exports = router;
