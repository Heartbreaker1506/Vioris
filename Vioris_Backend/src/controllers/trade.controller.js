const {
  listTradeListings,
  createTradeListing,
  getTradeListingById,
} = require('../services/trade.service');

async function listTradesHandler(req, res) {
  try {
    const listings = await listTradeListings(req.query || {});
    return res.status(200).json({
      success: true,
      count: listings.length,
      listings,
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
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
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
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
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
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
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

module.exports = {
  listTradesHandler,
  listMyTradesHandler,
  createTradeHandler,
  getTradeDetailHandler,
};
