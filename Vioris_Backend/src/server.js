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
const { shutdownPopmartTLS } = require('./services/popmartScraper.service');

const app = express();
const PORT = Number(process.env.PORT || 3000);

const defaultCorsOrigins = [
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
      // Allow same-origin / curl / Postman / mobile Capacitor requests without Origin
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
app.use(express.json({ limit: '2mb' }));

// Health check endpoint verifying PostgreSQL (Prisma - 8 tables) + Redis status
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

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`🚀 Vioris Backend listening on http://localhost:${PORT}`);
    console.log(`   - CORS Allowed  : http://localhost:5173`);
    console.log(`   - Health Check  : GET  http://localhost:${PORT}/api/v1/health`);
    console.log(`   - Demo Auth     : POST http://localhost:${PORT}/api/v1/auth/demo-login`);
    console.log(`   - SmartQueue    : POST http://localhost:${PORT}/api/v1/queues/join`);
    console.log(`   - Concerts      : GET  http://localhost:${PORT}/api/v1/concerts`);
    console.log(`   - PopMart US/UK : GET  http://localhost:${PORT}/api/v1/popmart/scrape?region=US|UK`);
    console.log(`   - Shopify Scan  : POST http://localhost:${PORT}/api/v1/popmart/shopify/scan`);
    console.log(`   - C2C Trades    : GET  http://localhost:${PORT}/api/v1/trades`);
    console.log(`   - Fair-Meet OSRM: POST http://localhost:${PORT}/api/v1/fair-meet/calculate`);
    console.log(`   - Book Meetup   : POST http://localhost:${PORT}/api/v1/fair-meet/book-meetup`);
    console.log(`   - PayOS Wallet  : POST http://localhost:${PORT}/api/v1/wallet/payos/create`);
    console.log(`   - Stripe Global : POST http://localhost:${PORT}/api/v1/wallet/stripe/create`);
  });

  const gracefulShutdown = async () => {
    console.log('\n🛑 Shutting down Vioris Backend...');
    await shutdownPopmartTLS();
    await prisma.$disconnect();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);
}

module.exports = app;
