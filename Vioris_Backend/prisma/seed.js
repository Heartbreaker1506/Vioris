const prisma = require('../src/config/prisma');
const { importAllRealData } = require('../scripts/importExcelData');

async function main() {
  console.log('🌱 Starting Vioris database seed (real Excel datasets)...');
  await importAllRealData();
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
