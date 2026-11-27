const { calculateFairMeetPoint } = require('../services/fairMeet.service');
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
 * GET /api/v1/fair-meet/venues
 * List all active PartnerVenue cafes in PostgreSQL
 */
async function listPartnerVenuesHandler(req, res) {
  try {
    const venues = await prisma.partnerVenue.findMany({
      where: { isActive: true },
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
  listPartnerVenuesHandler,
};

