const {
  listConcertTickets,
  scanTicketboxEvent,
  scanMelonTicketEvent,
  scanTicketmasterEvents,
  scanAxsEvents,
  scanAllConcerts,
} = require('../services/concertMonitor.service');
const { sendControllerError } = require('../middleware/error.middleware');

async function listConcertsHandler(req, res) {
  try {
    const concerts = await listConcertTickets(req.query || {});
    return res.status(200).json({
      success: true,
      count: concerts.length,
      concerts,
    });
  } catch (err) {
    return sendControllerError(res, err, 'Failed to load concerts');
  }
}

async function scanTicketboxHandler(req, res) {
  try {
    const result = await scanTicketboxEvent(req.body || {});
    return res.status(200).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'Ticketbox scan failed');
  }
}

async function scanMelonHandler(req, res) {
  try {
    const result = await scanMelonTicketEvent(req.body || {});
    return res.status(200).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'Melon Ticket scan failed');
  }
}

async function scanTicketmasterHandler(req, res) {
  try {
    const result = await scanTicketmasterEvents(req.body || {});
    return res.status(200).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'Ticketmaster scan failed');
  }
}

async function scanAxsHandler(req, res) {
  try {
    const result = await scanAxsEvents(req.body || {});
    return res.status(200).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'AXS scan failed');
  }
}

async function scanAllConcertsHandler(req, res) {
  try {
    const result = await scanAllConcerts();
    return res.status(200).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'Concert scan failed');
  }
}

module.exports = {
  listConcertsHandler,
  scanTicketboxHandler,
  scanMelonHandler,
  scanTicketmasterHandler,
  scanAxsHandler,
  scanAllConcertsHandler,
};
