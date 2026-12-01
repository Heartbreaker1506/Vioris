const express = require('express');
const {
  listTradesHandler,
  createTradeHandler,
  getTradeDetailHandler,
} = require('../controllers/trade.controller');

const router = express.Router();

router.get('/', listTradesHandler);
router.post('/', createTradeHandler);
router.get('/:id', getTradeDetailHandler);

module.exports = router;

