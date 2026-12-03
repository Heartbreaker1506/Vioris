const {
  listSmartQueues,
  joinSmartQueue,
  leaveSmartQueue,
} = require('../services/queue.service');

async function listQueuesHandler(req, res) {
  try {
    const queues = await listSmartQueues(req.query || {});
    return res.status(200).json({
      success: true,
      count: queues.length,
      queues,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
}

async function joinQueueHandler(req, res) {
  try {
    const result = await joinSmartQueue(req.body || {});
    return res.status(201).json(result);
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

async function cancelQueueHandler(req, res) {
  try {
    const result = await leaveSmartQueue(req.params.id);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
    });
  }
}

module.exports = {
  listQueuesHandler,
  joinQueueHandler,
  cancelQueueHandler,
};
