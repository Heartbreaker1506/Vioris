const express = require('express');
const {
  calculateFairMeetHandler,
  bookMeetupHandler,
  getBookingDetailHandler,
  confirmMeetupHandler,
  reportNoShowHandler,
  listPartnerVenuesHandler,
} = require('../controllers/fairMeet.controller');

const router = express.Router();

router.post('/calculate', calculateFairMeetHandler);
router.post('/book-meetup', bookMeetupHandler);
router.get('/bookings/:id', getBookingDetailHandler);
router.post('/bookings/:id/confirm', confirmMeetupHandler);
router.post('/bookings/:id/report-noshow', reportNoShowHandler);
router.get('/venues', listPartnerVenuesHandler);

module.exports = router;
