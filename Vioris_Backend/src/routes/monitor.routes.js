const express = require('express');
const {
  getMonitorStatus,
  runMonitorCycle,
} = require('../workers/autoMonitor.worker');

const router = express.Router();

router.get('/status', (req, res) => {
  return res.status(200).json({
    success: true,
    worker: getMonitorStatus(),
  });
});

router.post('/trigger', async (req, res) => {
  try {
    const summary = await runMonitorCycle();
    return res.status(200).json({
      success: true,
      summary,
      worker: getMonitorStatus(),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

module.exports = router;
