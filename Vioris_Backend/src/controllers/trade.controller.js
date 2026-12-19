const {
  listTradeListings,
  createTradeListing,
  getTradeListingById,
} = require('../services/trade.service');
const { sendControllerError } = require('../middleware/error.middleware');

async function listTradesHandler(req, res) {
  try {
    const listings = await listTradeListings(req.query || {});
    return res.status(200).json({
      success: true,
      count: listings.length,
      listings,
    });
  } catch (err) {
    return sendControllerError(res, err, 'Failed to load trade listings');
  }
}

async function listMyTradesHandler(req, res) {
  try {
    const listings = await listTradeListings({
      ...(req.query || {}),
      sellerId: req.user.id,
      status: req.query?.status || undefined,
    });
    return res.status(200).json({
      success: true,
      count: listings.length,
      listings,
    });
  } catch (err) {
    return sendControllerError(res, err, 'Failed to load your trade listings');
  }
}

async function createTradeHandler(req, res) {
  try {
    const listing = await createTradeListing({
      ...(req.body || {}),
      sellerId: req.user.id,
    });
    return res.status(201).json({
      success: true,
      listing,
    });
  } catch (err) {
    return sendControllerError(res, err, 'Failed to create trade listing');
  }
}

async function getTradeDetailHandler(req, res) {
  try {
    const listing = await getTradeListingById(
      req.params.id,
      req.query?.currency || 'USD'
    );
    return res.status(200).json({
      success: true,
      listing,
    });
  } catch (err) {
    return sendControllerError(res, err, 'Failed to load trade listing details');
  }
}

module.exports = {
  listTradesHandler,
  listMyTradesHandler,
  createTradeHandler,
  getTradeDetailHandler,
};
