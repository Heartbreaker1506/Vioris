const {
  listSmartQueues,
  joinSmartQueue,
  leaveSmartQueue,
  payCapturedCart,
} = require('../services/queue.service');
const { sendControllerError } = require('../middleware/error.middleware');

async function listQueuesHandler(req, res) {
  try {
    const filters = { ...(req.query || {}) };
    if (req.user && !filters.userId && filters.scope !== 'public') {
      filters.userId = req.user.id;
    }
    const queues = await listSmartQueues(filters);
    return res.status(200).json({
      success: true,
      count: queues.length,
      queues,
    });
  } catch (err) {
    return sendControllerError(res, err, 'Failed to list SmartQueues');
  }
}

async function listMyQueuesHandler(req, res) {
  try {
    const queues = await listSmartQueues({
      ...(req.query || {}),
      userId: req.user.id,
    });
    return res.status(200).json({
      success: true,
      count: queues.length,
      queues,
    });
  } catch (err) {
    return sendControllerError(res, err, 'Failed to list your SmartQueues');
  }
}

async function joinQueueHandler(req, res) {
  try {
    const result = await joinSmartQueue({
      ...(req.body || {}),
      userId: req.user.id,
    });
    return res.status(201).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'Failed to join SmartQueue');
  }
}

async function cancelQueueHandler(req, res) {
  try {
    const result = await leaveSmartQueue(req.params.id, req.user.id);
    return res.status(200).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'Failed to cancel SmartQueue slot');
  }
}

async function payCapturedCartHandler(req, res) {
  try {
    const result = await payCapturedCart({
      ...(req.body || {}),
      userId: req.user.id,
    });
    return res.status(200).json(result);
  } catch (err) {
    return sendControllerError(res, err, 'Failed to complete captured cart payment');
  }
}

module.exports = {
  listQueuesHandler,
  listMyQueuesHandler,
  joinQueueHandler,
  cancelQueueHandler,
  payCapturedCartHandler,
};
