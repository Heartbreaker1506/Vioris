const {
  calculateFairMeetPoint,
  bookMeetupWithEscrow,
  confirmMeetupBooking,
  reportMeetupNoShow,
  getMeetupBookingById,
  listUserMeetupBookings,
} = require('../services/fairMeet.service');
const prisma = require('../config/prisma');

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

async function bookMeetupHandler(req, res) {
  try {
    const result = await bookMeetupWithEscrow({
      ...(req.body || {}),
      buyerId: req.user.id,
    });
    return res.status(201).json(result);
  } catch (err) {
    const status = err.statusCode || 500;
    return res.status(status).json({
      success: false,
      error: err.message || 'Internal Server Error while booking Fair-Meet meetup',
    });
  }
}

async function listMyBookingsHandler(req, res) {
  try {
    const bookings = await listUserMeetupBookings(req.user.id);
    return res.status(200).json({
      success: true,
      count: bookings.length,
      bookings,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}

async function getBookingDetailHandler(req, res) {
  try {
    const booking = await getMeetupBookingById(req.params.id, req.user.id);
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
    const result = await confirmMeetupBooking(req.params.id, req.user.id);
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
      req.body?.absentParty,
      req.user.id
    );
    return res.status(200).json(result);
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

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
  listMyBookingsHandler,
  getBookingDetailHandler,
  confirmMeetupHandler,
  reportNoShowHandler,
  listPartnerVenuesHandler,
};
