const {
  calculateFairMeetPoint,
  bookMeetupWithEscrow,
  confirmMeetupBooking,
  reportMeetupNoShow,
  getMeetupBookingById,
} = require('../services/fairMeet.service');
const prisma = require('../config/prisma');

/**
 * POST /api/v1/fair-meet/calculate
 * Accepts 2 - 6 participant coordinates, calls OSRM Table API & Route API,
 * returns the fairest Partner Cafe + GeoJSON road geometries.
 */
async function calculateFairMeetHandler(req, res) {
  try {
    const result = await calculateFairMeetPoint(req.body);
    return res.status(200).json(result);
  } catch (err) {
    const status = err.statusCode || 500;
    return res.status(status).json({
      success: false,
      error: err.message || 'Internal Server Error while calculating Fair Meet point',
    });
  }
}

/**
 * POST /api/v1/fair-meet/book-meetup
 * Locks 30 Credits deposit from both Buyer & Seller, calculates fairest Partner Cafe
 * via OSRM, and persists MeetupBooking with GeoJSON routes.
 */
async function bookMeetupHandler(req, res) {
  try {
    const result = await bookMeetupWithEscrow(req.body || {});
    return res.status(201).json(result);
  } catch (err) {
    const status = err.statusCode || 500;
    return res.status(status).json({
      success: false,
      error: err.message || 'Internal Server Error while booking Fair-Meet meetup',
    });
  }
}

async function getBookingDetailHandler(req, res) {
  try {
    const booking = await getMeetupBookingById(req.params.id);
    return res.status(200).json({ success: true, booking });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

async function confirmMeetupHandler(req, res) {
  try {
    const result = await confirmMeetupBooking(req.params.id);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

async function reportNoShowHandler(req, res) {
  try {
    const result = await reportMeetupNoShow(
      req.params.id,
      req.body?.absentParty
    );
    return res.status(200).json(result);
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

/**
 * GET /api/v1/fair-meet/venues
 * List all active PartnerVenue cafes in PostgreSQL
 */
async function listPartnerVenuesHandler(req, res) {
  try {
    const where = { isActive: true };
    if (req.query?.city) {
      where.city = String(req.query.city);
    }
    if (req.query?.countryCode) {
      where.countryCode = String(req.query.countryCode).toUpperCase();
    }
    const venues = await prisma.partnerVenue.findMany({
      where,
      orderBy: { rating: 'desc' },
    });
    return res.status(200).json({
      success: true,
      count: venues.length,
      venues,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}

module.exports = {
  calculateFairMeetHandler,
  bookMeetupHandler,
  getBookingDetailHandler,
  confirmMeetupHandler,
  reportNoShowHandler,
  listPartnerVenuesHandler,
};
