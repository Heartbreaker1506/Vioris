const express = require('express');
const {
  listTradesHandler,
  listMyTradesHandler,
  createTradeHandler,
  getTradeDetailHandler,
} = require('../controllers/trade.controller');
const { requireAuth } = require('../middleware/auth.middleware');

const router = express.Router();

router.get('/my', requireAuth, listMyTradesHandler);
router.get('/', listTradesHandler);
router.post('/', requireAuth, createTradeHandler);
router.get('/:id', getTradeDetailHandler);

module.exports = router;
