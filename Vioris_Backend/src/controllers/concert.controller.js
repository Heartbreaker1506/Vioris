const {
  listConcertTickets,
  scanTicketboxEvent,
  scanMelonTicketEvent,
  scanAllConcerts,
} = require('../services/concertMonitor.service');

async function listConcertsHandler(req, res) {
  try {
    const concerts = await listConcertTickets(req.query || {});
    return res.status(200).json({
      success: true,
      count: concerts.length,
      concerts,
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

async function scanTicketboxHandler(req, res) {
  try {
    const result = await scanTicketboxEvent(req.body || {});
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}

async function scanMelonHandler(req, res) {
  try {
    const result = await scanMelonTicketEvent(req.body || {});
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}

async function scanAllConcertsHandler(req, res) {
  try {
    const result = await scanAllConcerts();
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}

module.exports = {
  listConcertsHandler,
  scanTicketboxHandler,
  scanMelonHandler,
  scanAllConcertsHandler,
};
