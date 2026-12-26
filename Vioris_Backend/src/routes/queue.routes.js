const express = require('express');
const {
  listQueuesHandler,
  listMyQueuesHandler,
  joinQueueHandler,
  cancelQueueHandler,
  payCapturedCartHandler,
} = require('../controllers/queue.controller');
const { requireAuth, optionalAuth } = require('../middleware/auth.middleware');

const router = express.Router();

router.get('/my', requireAuth, listMyQueuesHandler);
router.get('/', optionalAuth, listQueuesHandler);
router.post('/join', requireAuth, joinQueueHandler);
router.post('/captured-cart/pay', requireAuth, payCapturedCartHandler);
router.post('/:id/cancel', requireAuth, cancelQueueHandler);

module.exports = router;
