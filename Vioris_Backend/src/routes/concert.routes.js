const express = require('express');
const {
  listConcertsHandler,
  scanTicketboxHandler,
  scanMelonHandler,
  scanAllConcertsHandler,
} = require('../controllers/concert.controller');

const router = express.Router();

router.get('/', listConcertsHandler);
router.post('/ticketbox/scan', scanTicketboxHandler);
router.post('/melon/scan', scanMelonHandler);
router.post('/scan-all', scanAllConcertsHandler);

module.exports = router;
