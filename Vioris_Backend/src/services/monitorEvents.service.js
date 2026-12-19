const EventEmitter = require('events');

const monitorBus = new EventEmitter();
monitorBus.setMaxListeners(100);

const sseClients = new Set();

function broadcastSseEvent(eventName, payload) {
  const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(serialized);
    } catch (_) {
      sseClients.delete(res);
    }
  }
}

function registerSseClient(res, user = null) {
  sseClients.add(res);
  const cleanup = () => {
    sseClients.delete(res);
  };
  res.on('close', cleanup);
  res.on('finish', cleanup);

  try {
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        ok: true,
        connectedAt: new Date().toISOString(),
        userId: user?.id || null,
        connectedClients: sseClients.size,
      })}\n\n`
    );
  } catch (_) {
    sseClients.delete(res);
  }

  return cleanup;
}

function emitRestockAlert(eventPayload = {}) {
  const normalized = {
    skuCode: String(eventPayload.skuCode || 'VIORIS-DROP'),
    name: String(eventPayload.name || 'Vioris Restock Alert'),
    stockStatus: String(eventPayload.stockStatus || 'IN_STOCK'),
    checkoutUrl: eventPayload.checkoutUrl || null,
    platform: eventPayload.platform || null,
    countryCode: eventPayload.countryCode || null,
    targetId: eventPayload.targetId || null,
    title: eventPayload.title || `🎁 ${eventPayload.name || 'Vioris Restock'}`,
    message: eventPayload.message || 'Phát hiện hàng mở bán thực tế!',
    roiPercent: eventPayload.roiPercent ?? null,
    detectedAt: eventPayload.detectedAt || new Date().toISOString(),
  };

  monitorBus.emit('restock', normalized);
  broadcastSseEvent('restock', normalized);
  return normalized;
}

function getConnectedStreamClientsCount() {
  return sseClients.size;
}

module.exports = {
  monitorBus,
  registerSseClient,
  broadcastSseEvent,
  emitRestockAlert,
  getConnectedStreamClientsCount,
};
