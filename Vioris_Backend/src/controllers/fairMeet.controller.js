const {
  calculateFairMeetPoint,
  bookMeetupWithEscrow,
  confirmMeetupBooking,
  reportMeetupNoShow,
  getMeetupBookingById,
  listUserMeetupBookings,
} = require('../services/fairMeet.service');
const prisma = require('../config/prisma');
const { sendControllerError } = require('../middleware/error.middleware');

async function calculateFairMeetHandler(req, res) {
  try {
    const result = await calculateFairMeetPoint(req.body);
    return res.status(200).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'Failed to calculate Fair-Meet point');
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
    return sendControllerError(res, err, 'Failed to book Fair-Meet meetup');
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
    return sendControllerError(res, err, 'Failed to list bookings');
  }
}

async function getBookingDetailHandler(req, res) {
  try {
    const booking = await getMeetupBookingById(req.params.id, req.user.id);
    return res.status(200).json({ success: true, booking });
  } catch (err) {
    return sendControllerError(res, err, 'Failed to load booking details');
  }
}

async function confirmMeetupHandler(req, res) {
  try {
    const result = await confirmMeetupBooking(req.params.id, req.user.id);
    return res.status(200).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'Failed to confirm meetup');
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
    return sendControllerError(res, err, 'Failed to report meetup no-show');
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
    return sendControllerError(res, err, 'Failed to fetch partner venues');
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
