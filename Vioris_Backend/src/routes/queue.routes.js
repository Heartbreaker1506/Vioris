const express = require('express');
const {
  listQueuesHandler,
  joinQueueHandler,
  cancelQueueHandler,
} = require('../controllers/queue.controller');

const router = express.Router();

router.get('/', listQueuesHandler);
router.post('/join', joinQueueHandler);
router.post('/:id/cancel', cancelQueueHandler);

module.exports = router;
