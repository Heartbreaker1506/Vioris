const { rateLimit } = require('express-rate-limit');

function rateLimitExceededHandler(req, res) {
  const resetMs = req.rateLimit?.resetTime
    ? req.rateLimit.resetTime.getTime() - Date.now()
    : 60000;
  return res.status(429).json({
    success: false,
    error: 'Too many requests, please slow down and try again shortly.',
    retryAfterSeconds: Math.max(1, Math.ceil(resetMs / 1000)),
  });
}

const globalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_GLOBAL_MAX || 400),
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    const p = req.path || '';
    return (
      p === '/ping' ||
      p === '/health' ||
      p === '/wallet/global/webhook' ||
      p === '/wallet/payos/webhook' ||
      p === '/monitor/stream'
    );
  },
  handler: rateLimitExceededHandler,
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_AUTH_MAX || 40),
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitExceededHandler,
});

const scraperActionLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.RATE_LIMIT_SCRAPE_MAX || 30),
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitExceededHandler,
});

module.exports = {
  globalApiLimiter,
  authLimiter,
  scraperActionLimiter,
};
