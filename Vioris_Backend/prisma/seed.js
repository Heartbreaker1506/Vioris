const fs = require('fs');
const path = require('path');
const prisma = require('../src/config/prisma');
const { importAllRealData } = require('../scripts/importExcelData');
const { importUsUkHubsAndC2cListings } = require('../scripts/importUsUkAndC2cData');
const { ensureInternationalConcerts } = require('../src/services/concertMonitor.service');

const EXCEL_CHECK_PATH = path.resolve(
  __dirname,
  '../../50 SKU Vàng (Art Toys & Concert) - Vioris.xlsx'
);
const SEED_DATA_DIR = path.resolve(__dirname, './seed-data');

async function seedFromJsonSnapshot() {
  console.log('📦 Excel files not found on disk -> seeding from JSON snapshot (Cloud mode)...');
  const targets = JSON.parse(
    fs.readFileSync(path.join(SEED_DATA_DIR, 'scarcityTargets.json'), 'utf8')
  );
  const venues = JSON.parse(
    fs.readFileSync(path.join(SEED_DATA_DIR, 'partnerVenues.json'), 'utf8')
  );
  const listings = JSON.parse(
    fs.readFileSync(path.join(SEED_DATA_DIR, 'tradeListings.json'), 'utf8')
  );

  await prisma.meetupBooking.deleteMany({});
  await prisma.tradeListing.deleteMany({});
  await prisma.dropAlertLog.deleteMany({});
  await prisma.smartQueue.deleteMany({});
  await prisma.creditTransaction.deleteMany({});
  await prisma.scarcityTarget.deleteMany({});
  await prisma.partnerVenue.deleteMany({});

  const userConfigs = [
    {
      email: 'vip.hunter@vioris.io',
      fullName: 'Minh Quân (VIP Collector)',
      phone: '0909123456',
      tier: 'VIP',
      credits: 500,
      countryCode: 'VN',
      preferredCurrency: 'USD',
      defaultLat: 10.7725,
      defaultLng: 106.698,
    },
    {
      email: 'member@vioris.io',
      fullName: 'Lan Anh (PopMart Fan)',
      phone: '0918234567',
      tier: 'FREE',
      credits: 150,
      countryCode: 'VN',
      preferredCurrency: 'VND',
      defaultLat: 10.7992,
      defaultLng: 106.6852,
    },
    {
      email: 'london.trader@vioris.io',
      fullName: 'Hoàng Nam (London Collector)',
      phone: '+447700900123',
      tier: 'PRO',
      credits: 250,
      countryCode: 'UK',
      preferredCurrency: 'GBP',
      defaultLat: 51.512868,
      defaultLng: -0.127371,
    },
    {
      email: 'nyc.collector@vioris.io',
      fullName: 'Alex Chen (NYC & LA Collector)',
      phone: '+12125550199',
      tier: 'PRO',
      credits: 300,
      countryCode: 'US',
      preferredCurrency: 'USD',
      defaultLat: 40.748244,
      defaultLng: -73.985107,
    },
  ];

  const userByEmail = new Map();
  for (const cfg of userConfigs) {
    const u = await prisma.user.upsert({
      where: { email: cfg.email },
      update: { isActive: true },
      create: cfg,
    });
    userByEmail.set(cfg.email, u);
  }

  await prisma.partnerVenue.createMany({ data: venues });

  const targetBySku = new Map();
  const createdTargets = [];
  const vipUser = userByEmail.get('vip.hunter@vioris.io');
  for (const t of targets) {
    const created = await prisma.scarcityTarget.create({
      data: {
        ...t,
        userId: vipUser.id,
      },
    });
    createdTargets.push(created);
    if (created.skuId) targetBySku.set(created.skuId.toUpperCase(), created.id);
  }

  for (const l of listings) {
    const seller = userByEmail.get(l.sellerEmail) || vipUser;
    const targetId = l.targetSkuId
      ? targetBySku.get(l.targetSkuId.toUpperCase()) || null
      : null;

    await prisma.tradeListing.create({
      data: {
        sellerId: seller.id,
        targetId,
        title: l.title,
        description: l.description,
        listingType: l.listingType,
        condition: l.condition,
        basePriceUsd: l.basePriceUsd,
        originalAmount: l.originalAmount,
        currency: l.currency,
        countryCode: l.countryCode,
        wantedNote: l.wantedNote,
        images: l.images,
        meetupLat: l.meetupLat,
        meetupLng: l.meetupLng,
        status: l.status || 'ACTIVE',
      },
    });
  }

  if (createdTargets[0]) {
    await prisma.smartQueue.create({
      data: {
        userId: vipUser.id,
        targetId: createdTargets[0].id,
        priorityScore: 150,
        creditsStaked: 50,
        position: 1,
        status: 'WAITING',
        autoReserve: true,
      },
    });
    await prisma.dropAlertLog.create({
      data: {
        targetId: createdTargets[0].id,
        userId: vipUser.id,
        alertType: 'BOX_AVAILABLE',
        channel: 'PUSH',
        title: `🎁 ${createdTargets[0].name} sẵn sàng theo dõi!`,
        message: 'Đã đồng bộ 54 Targets (50 SKU + 4 Concert), 70 Safe Hubs và 20 tin C2C.',
        checkoutUrl: createdTargets[0].targetUrl,
        status: 'SENT',
      },
    });
  }

  console.log(
    `✅ Cloud JSON Seed complete: ${createdTargets.length} targets, ${venues.length} venues, ${listings.length} listings!`
  );
}

async function seedDatabase() {
  const hasExcel = fs.existsSync(EXCEL_CHECK_PATH);
  if (hasExcel) {
    console.log('🌱 Starting Vioris database seed from Excel datasets...');
    await importAllRealData();
    await importUsUkHubsAndC2cListings();
    const concerts = await ensureInternationalConcerts();
    console.log(`🎫 Ensured ${concerts.length} international Melon/Global concert targets.`);
  } else {
    await seedFromJsonSnapshot();
  }
}

if (require.main === module) {
  seedDatabase()
    .catch((e) => {
      console.error('❌ Seed failed:', e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

module.exports = {
  seedDatabase,
  seedFromJsonSnapshot,
};
