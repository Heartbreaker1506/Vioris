require('dotenv').config();
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const prisma = require('../src/config/prisma');

const BACKUP_DIR = path.resolve(__dirname, '../backups');
const RETENTION_COUNT = Math.max(3, Number(process.env.BACKUP_RETENTION_COUNT || 14));

function buildTimestampLabel(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}-${pad(
    date.getUTCHours()
  )}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

function pruneOldBackups(dir, keepCount) {
  if (!fs.existsSync(dir)) return [];
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('vioris-backup-') && (f.endsWith('.json.gz') || f.endsWith('.sql.gz')))
    .map((f) => ({
      name: f,
      fullPath: path.join(dir, f),
      mtimeMs: fs.statSync(path.join(dir, f)).mtimeMs,
    }))
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  const removed = [];
  if (files.length > keepCount * 2) {
    for (const stale of files.slice(keepCount * 2)) {
      fs.unlinkSync(stale.fullPath);
      removed.push(stale.name);
    }
  }
  return removed;
}

async function runDatabaseBackup() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = buildTimestampLabel();

  const [
    users,
    scarcityTargets,
    smartQueues,
    dropAlertLogs,
    partnerVenues,
    creditTransactions,
    tradeListings,
    meetupBookings,
  ] = await Promise.all([
    prisma.user.findMany({
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        tier: true,
        credits: true,
        countryCode: true,
        preferredCurrency: true,
        defaultLat: true,
        defaultLng: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.scarcityTarget.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.smartQueue.findMany({ orderBy: { joinedAt: 'asc' } }),
    prisma.dropAlertLog.findMany({ orderBy: { detectedAt: 'desc' }, take: 5000 }),
    prisma.partnerVenue.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.creditTransaction.findMany({ orderBy: { createdAt: 'desc' }, take: 10000 }),
    prisma.tradeListing.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.meetupBooking.findMany({ orderBy: { createdAt: 'asc' } }),
  ]);

  const snapshot = {
    meta: {
      service: 'vioris-backend',
      exportedAt: new Date().toISOString(),
      retentionDays: RETENTION_COUNT,
      counts: {
        User: users.length,
        ScarcityTarget: scarcityTargets.length,
        SmartQueue: smartQueues.length,
        DropAlertLog: dropAlertLogs.length,
        PartnerVenue: partnerVenues.length,
        CreditTransaction: creditTransactions.length,
        TradeListing: tradeListings.length,
        MeetupBooking: meetupBookings.length,
      },
    },
    tables: {
      User: users,
      ScarcityTarget: scarcityTargets,
      SmartQueue: smartQueues,
      DropAlertLog: dropAlertLogs,
      PartnerVenue: partnerVenues,
      CreditTransaction: creditTransactions,
      TradeListing: tradeListings,
      MeetupBooking: meetupBookings,
    },
  };

  const jsonGzName = `vioris-backup-${stamp}.json.gz`;
  const jsonGzPath = path.join(BACKUP_DIR, jsonGzName);
  const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(snapshot, null, 2), 'utf8'));
  fs.writeFileSync(jsonGzPath, compressed);

  // Optional native pg_dump SQL backup if pg_dump CLI & connection URL exist
  let pgDumpGzName = null;
  const dumpUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (dumpUrl) {
    try {
      const sqlOut = execFileSync('pg_dump', ['--no-owner', '--no-privileges', dumpUrl], {
        maxBuffer: 32 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      pgDumpGzName = `vioris-backup-${stamp}.sql.gz`;
      fs.writeFileSync(path.join(BACKUP_DIR, pgDumpGzName), zlib.gzipSync(sqlOut));
    } catch (_) {
      // pg_dump binary not required; Prisma logical .json.gz snapshot already succeeded
    }
  }

  const pruned = pruneOldBackups(BACKUP_DIR, RETENTION_COUNT);

  console.log('💾 VIORIS DAILY DATABASE BACKUP COMPLETE');
  console.log(`   - JSON Snapshot : ${jsonGzPath} (${compressed.length} bytes)`);
  if (pgDumpGzName) {
    console.log(`   - pg_dump SQL   : ${path.join(BACKUP_DIR, pgDumpGzName)}`);
  }
  console.log(`   - Table Counts  : ${JSON.stringify(snapshot.meta.counts)}`);
  if (pruned.length > 0) {
    console.log(`   - Pruned Old    : ${pruned.join(', ')}`);
  }

  return {
    jsonGzPath,
    pgDumpGzName,
    counts: snapshot.meta.counts,
    sizeBytes: compressed.length,
  };
}

if (require.main === module) {
  runDatabaseBackup()
    .catch((err) => {
      console.error('❌ Database backup failed:', err.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

module.exports = { runDatabaseBackup };
