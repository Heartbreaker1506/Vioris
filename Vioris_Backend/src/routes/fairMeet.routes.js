const express = require('express');
const {
  calculateFairMeetHandler,
  listPartnerVenuesHandler,
} = require('../controllers/fairMeet.controller');

const router = express.Router();

router.post('/calculate', calculateFairMeetHandler);
router.get('/venues', listPartnerVenuesHandler);

module.exports = router;

