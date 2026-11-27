require('dotenv').config();
const express = require('express');
const cors = require('cors');
const prisma = require('./config/prisma');
const cacheService = require('./config/redis');
const fairMeetRoutes = require('./routes/fairMeet.routes');
const popmartRoutes = require('./routes/popmart.routes');
const { shutdownPopmartTLS } = require('./services/popmartScraper.service');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Health check endpoint verifying PostgreSQL (Prisma) + Redis status
app.get('/api/v1/health', async (req, res) => {
  try {
    const [
      userCount,
      targetCount,
      queueCount,
      alertCount,
      venueCount,
      txCount,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.scarcityTarget.count(),
      prisma.smartQueue.count(),
      prisma.dropAlertLog.count(),
      prisma.partnerVenue.count(),
      prisma.creditTransaction.count(),
    ]);

    return res.status(200).json({
      success: true,
      service: 'vioris-backend',
      status: 'OK',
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
app.use('/api/v1/fair-meet', fairMeetRoutes);
app.use('/api/v1/popmart', popmartRoutes);

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`🚀 Vioris Backend listening on http://localhost:${PORT}`);
    console.log(`   - Health Check : GET  http://localhost:${PORT}/api/v1/health`);
    console.log(`   - PopMart TLS  : GET  http://localhost:${PORT}/api/v1/popmart/scrape`);
    console.log(`   - Fair Meet API: POST http://localhost:${PORT}/api/v1/fair-meet/calculate`);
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

