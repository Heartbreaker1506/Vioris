require('dotenv').config();
const express = require('express');
const cors = require('cors');
const prisma = require('./config/prisma');
const cacheService = require('./config/redis');
const authRoutes = require('./routes/auth.routes');
const queueRoutes = require('./routes/queue.routes');
const concertRoutes = require('./routes/concert.routes');
const fairMeetRoutes = require('./routes/fairMeet.routes');
const popmartRoutes = require('./routes/popmart.routes');
const tradeRoutes = require('./routes/trade.routes');
const walletRoutes = require('./routes/wallet.routes');
const monitorRoutes = require('./routes/monitor.routes');
const { globalStripeWebhookHandler } = require('./controllers/wallet.controller');
const { shutdownPopmartTLS } = require('./services/popmartScraper.service');
const {
  startAutoMonitorWorker,
  stopAutoMonitorWorker,
  getMonitorStatus,
} = require('./workers/autoMonitor.worker');

const app = express();
const PORT = Number(process.env.PORT || 3000);

const defaultCorsOrigins = [
  'https://heartbreaker1506.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'capacitor://localhost',
  'http://localhost',
];
const envCorsOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const allowedOrigins = new Set([...defaultCorsOrigins, ...envCorsOrigins]);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-vioris-user-id'],
  })
);

// Stripe Webhook MUST receive raw Buffer BEFORE express.json() parses body
app.post(
  '/api/v1/wallet/global/webhook',
  express.raw({ type: 'application/json' }),
  globalStripeWebhookHandler
);

app.use(express.json({ limit: '2mb' }));

// Health check endpoint verifying PostgreSQL (Prisma - 8 tables) + Redis + Auto-Monitor Worker
app.get('/api/v1/health', async (req, res) => {
  try {
    const [
      userCount,
      targetCount,
      queueCount,
      alertCount,
      venueCount,
      txCount,
      tradeCount,
      bookingCount,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.scarcityTarget.count(),
      prisma.smartQueue.count(),
      prisma.dropAlertLog.count(),
      prisma.partnerVenue.count(),
      prisma.creditTransaction.count(),
      prisma.tradeListing.count(),
      prisma.meetupBooking.count(),
    ]);

    return res.status(200).json({
      success: true,
      service: 'vioris-backend',
      status: 'OK',
      corsOrigins: Array.from(allowedOrigins),
      autoMonitor: getMonitorStatus(),
      database: {
        provider: 'PostgreSQL (Prisma)',
        connected: true,
        counts: {
          User: userCount,
          ScarcityTarget: targetCount,
          SmartQueue: queueCount,
          DropAlertLog: alertCount,
          PartnerVenue: venueCount,
          CreditTransaction: txCount,
          TradeListing: tradeCount,
          MeetupBooking: bookingCount,
        },
      },
      cache: {
        redisConnected: cacheService.isConnected(),
        mode: cacheService.isConnected() ? 'REDIS_LIVE' : 'IN_MEMORY_FALLBACK',
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      status: 'ERROR',
      error: err.message,
    });
  }
});

// Core Vioris Routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/queues', queueRoutes);
app.use('/api/v1/concerts', concertRoutes);
app.use('/api/v1/fair-meet', fairMeetRoutes);
app.use('/api/v1/popmart', popmartRoutes);
app.use('/api/v1/trades', tradeRoutes);
app.use('/api/v1/wallet', walletRoutes);
app.use('/api/v1/monitor', monitorRoutes);

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`🚀 Vioris Backend listening on http://localhost:${PORT}`);
    console.log(`   - CORS Origins   : ${Array.from(allowedOrigins).join(', ')}`);
    console.log(`   - Health Check   : GET  http://localhost:${PORT}/api/v1/health`);
    console.log(`   - JWT Auth       : POST http://localhost:${PORT}/api/v1/auth/register | /login`);
    console.log(`   - Stripe Checkout: POST http://localhost:${PORT}/api/v1/wallet/global/create-checkout`);
    console.log(`   - Stripe Webhook : POST http://localhost:${PORT}/api/v1/wallet/global/webhook`);
    console.log(`   - Auto-Monitor   : GET  http://localhost:${PORT}/api/v1/monitor/status`);
  });

  if (process.env.ENABLE_AUTO_MONITOR !== 'false') {
    startAutoMonitorWorker(Number(process.env.MONITOR_INTERVAL_SEC || 120));
  }

  const gracefulShutdown = async () => {
    console.log('\n🛑 Shutting down Vioris Backend...');
    stopAutoMonitorWorker();
    await shutdownPopmartTLS();
    await prisma.$disconnect();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);
}

module.exports = app;
