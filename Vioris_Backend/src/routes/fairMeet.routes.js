const express = require('express');
const {
  calculateFairMeetHandler,
  bookMeetupHandler,
  listMyBookingsHandler,
  getBookingDetailHandler,
  confirmMeetupHandler,
  reportNoShowHandler,
  listPartnerVenuesHandler,
} = require('../controllers/fairMeet.controller');
const { requireAuth } = require('../middleware/auth.middleware');

const router = express.Router();

router.post('/calculate', calculateFairMeetHandler);
router.post('/book-meetup', requireAuth, bookMeetupHandler);
router.get('/bookings/my', requireAuth, listMyBookingsHandler);
router.get('/bookings/:id', requireAuth, getBookingDetailHandler);
router.post('/bookings/:id/confirm', requireAuth, confirmMeetupHandler);
router.post('/bookings/:id/report-noshow', requireAuth, reportNoShowHandler);
router.get('/venues', listPartnerVenuesHandler);

module.exports = router;
