require('dotenv').config();
const prisma = require('../src/config/prisma');
const { seedDatabase } = require('../prisma/seed');

async function seedIfEmpty() {
  const [venueCount, targetCount, listingCount] = await Promise.all([
    prisma.partnerVenue.count(),
    prisma.scarcityTarget.count(),
    prisma.tradeListing.count(),
  ]);

  if (venueCount >= 70 && targetCount >= 50 && listingCount >= 20) {
    console.log(
      `✅ Database already seeded (${targetCount} targets, ${venueCount} venues, ${listingCount} C2C listings). Skipping.`
    );
    return;
  }

  console.log(
    `🌱 Database incomplete (targets=${targetCount}, venues=${venueCount}, listings=${listingCount}) -> running automatic seed...`
  );
  await seedDatabase();
}

seedIfEmpty()
  .catch((err) => {
    console.error('❌ seedIfEmpty failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
