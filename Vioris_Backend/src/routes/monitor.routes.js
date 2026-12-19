const express = require('express');
const prisma = require('../config/prisma');
const {
  getMonitorStatus,
  runMonitorCycle,
} = require('../workers/autoMonitor.worker');
const {
  loadWatchlist,
  reloadWatchlist,
} = require('../services/watchlist.service');
const {
  registerSseClient,
  emitRestockAlert,
} = require('../services/monitorEvents.service');
const { requireAuth, requireAuthStream } = require('../middleware/auth.middleware');
const { scraperActionLimiter } = require('../middleware/rateLimit.middleware');
const { sendControllerError } = require('../middleware/error.middleware');

const router = express.Router();

router.get('/status', (req, res) => {
  return res.status(200).json({
    success: true,
    sseSupported: true,
    worker: getMonitorStatus(),
  });
});

/**
 * Real-Time Drop Restock Alert Stream (Server-Sent Events)
 * Supports `?token=<jwt>` (for browser EventSource) or `Authorization: Bearer <jwt>`.
 */
router.get('/stream', requireAuthStream, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  const cleanup = registerSseClient(res, req.user);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: keepalive ${Date.now()}\n\n`);
    } catch (_) {
      clearInterval(heartbeat);
      cleanup();
    }
  }, 25000);
  if (heartbeat.unref) heartbeat.unref();

  req.on('close', () => {
    clearInterval(heartbeat);
    cleanup();
  });
});

router.get('/watchlist', requireAuth, (req, res) => {
  return res.status(200).json({
    success: true,
    watchlist: loadWatchlist(),
  });
});

router.post('/watchlist/reload', requireAuth, (req, res) => {
  const reloaded = reloadWatchlist();
  return res.status(200).json({
    success: true,
    message: 'Watchlist V2 reloaded',
    watchlist: reloaded,
  });
});

router.post('/trigger', requireAuth, scraperActionLimiter, async (req, res) => {
  try {
    const summary = await runMonitorCycle();
    return res.status(200).json({
      success: true,
      summary,
      worker: getMonitorStatus(),
    });
  } catch (err) {
    return sendControllerError(res, err, 'Auto-monitor trigger failed');
  }
});

/**
 * QA / Alarm Test endpoint emitting a live SSE `restock` push (+ optional DropAlertLog)
 */
router.post('/test-alert', requireAuth, scraperActionLimiter, async (req, res) => {
  try {
    const skuCode = String(req.body?.skuCode || 'PM-675-MAC-SEC');
    const target = await prisma.scarcityTarget.findFirst({
      where: { skuId: skuCode },
    });

    const eventPayload = emitRestockAlert({
      skuCode: target?.skuId || skuCode,
      name: req.body?.name || target?.name || 'Labubu Exciting Macaron Secret Restock',
      stockStatus: 'IN_STOCK',
      checkoutUrl:
        req.body?.checkoutUrl ||
        target?.targetUrl ||
        'https://www.popmart.com/us/pop-now/set/40',
      platform: target?.platform || 'POPMART_US',
      countryCode: target?.countryCode || 'US',
      targetId: target?.id || null,
      title: `🚨 QA 2AM Restock Siren: ${target?.name || skuCode}`,
      message: 'Real-time SSE push signal verified for Vioris Drop Alarm.',
    });

    return res.status(200).json({
      success: true,
      emitted: eventPayload,
      worker: getMonitorStatus(),
    });
  } catch (err) {
    return sendControllerError(res, err, 'Failed to emit test restock alert');
  }
});

module.exports = router;
