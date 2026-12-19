const express = require('express');
const {
  listConcertsHandler,
  scanTicketboxHandler,
  scanMelonHandler,
  scanTicketmasterHandler,
  scanAxsHandler,
  scanAllConcertsHandler,
} = require('../controllers/concert.controller');
const { requireAuth } = require('../middleware/auth.middleware');
const { scraperActionLimiter } = require('../middleware/rateLimit.middleware');

const router = express.Router();

router.get('/', listConcertsHandler);
router.post('/ticketbox/scan', requireAuth, scraperActionLimiter, scanTicketboxHandler);
router.post('/melon/scan', requireAuth, scraperActionLimiter, scanMelonHandler);
router.post('/ticketmaster/scan', requireAuth, scraperActionLimiter, scanTicketmasterHandler);
router.post('/axs/scan', requireAuth, scraperActionLimiter, scanAxsHandler);
router.post('/scan-all', requireAuth, scraperActionLimiter, scanAllConcertsHandler);

module.exports = router;
