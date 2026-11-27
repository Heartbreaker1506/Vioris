const express = require('express');
const {
  scrapePopmartHandler,
  checkFingerprintHandler,
  listScarcityTargetsHandler,
} = require('../controllers/popmart.controller');

const router = express.Router();

router.get('/scrape', scrapePopmartHandler);
router.post('/scrape', scrapePopmartHandler);
router.get('/fingerprint', checkFingerprintHandler);
router.get('/targets', listScarcityTargetsHandler);

module.exports = router;

