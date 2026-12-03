const prisma = require('../src/config/prisma');
const { importAllRealData } = require('../scripts/importExcelData');
const { importUsUkHubsAndC2cListings } = require('../scripts/importUsUkAndC2cData');
const { ensureInternationalConcerts } = require('../src/services/concertMonitor.service');

async function main() {
  console.log('🌱 Starting Vioris full database seed (VN + US + UK + C2C + Concerts)...');
  await importAllRealData();
  await importUsUkHubsAndC2cListings();
  const concerts = await ensureInternationalConcerts();
  console.log(`🎫 Ensured ${concerts.length} international Melon/Global concert targets.`);
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
