require('dotenv').config();
const fs = require('fs');
const path = require('path');
const prisma = require('../src/config/prisma');

const OUT_DIR = path.resolve(__dirname, '../prisma/seed-data');

async function exportSnapshot() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const [targets, venues, listings] = await Promise.all([
    prisma.scarcityTarget.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.partnerVenue.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.tradeListing.findMany({
      include: {
        seller: { select: { email: true } },
        target: { select: { skuId: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const cleanTargets = targets.map((t) => ({
    name: t.name,
    category: t.category,
    platform: t.platform,
    countryCode: t.countryCode,
    spuExtId: t.spuExtId,
    skuId: t.skuId,
    targetUrl: t.targetUrl,
    imageUrl: t.imageUrl,
    price: t.price !== null ? Number(t.price) : null,
    basePriceUsd: t.basePriceUsd !== null ? Number(t.basePriceUsd) : null,
    currency: t.currency,
    retailPriceVnd: t.retailPriceVnd !== null ? Number(t.retailPriceVnd) : null,
    resaleRefVnd: t.resaleRefVnd !== null ? Number(t.resaleRefVnd) : null,
    sourceChannel: t.sourceChannel,
    shopifyDomain: t.shopifyDomain,
    shopifyHandle: t.shopifyHandle,
    stockStatus: t.stockStatus,
    availableBoxes: t.availableBoxes,
    checkIntervalSec: t.checkIntervalSec,
    isActive: t.isActive,
    metadata: t.metadata,
  }));

  const cleanVenues = venues.map((v) => ({
    name: v.name,
    brand: v.brand,
    category: v.category,
    address: v.address,
    district: v.district,
    city: v.city,
    countryCode: v.countryCode,
    currency: v.currency,
    latitude: v.latitude,
    longitude: v.longitude,
    googlePlaceId: v.googlePlaceId,
    googleMapsUrl: v.googleMapsUrl,
    rating: v.rating,
    reviewCount: v.reviewCount,
    priceRange: v.priceRange,
    openHours: v.openHours,
    securityNote: v.securityNote,
    imageUrl: v.imageUrl,
    isPartner: v.isPartner,
    commissionRate: v.commissionRate,
    amenities: v.amenities,
    isActive: v.isActive,
  }));

  const cleanListings = listings.map((l) => ({
    sellerEmail: l.seller?.email || 'vip.hunter@vioris.io',
    targetSkuId: l.target?.skuId || null,
    title: l.title,
    description: l.description,
    listingType: l.listingType,
    condition: l.condition,
    basePriceUsd: Number(l.basePriceUsd),
    originalAmount: Number(l.originalAmount),
    currency: l.currency,
    countryCode: l.countryCode,
    wantedNote: l.wantedNote,
    images: l.images,
    meetupLat: l.meetupLat,
    meetupLng: l.meetupLng,
    status: l.status,
  }));

  fs.writeFileSync(
    path.join(OUT_DIR, 'scarcityTargets.json'),
    JSON.stringify(cleanTargets, null, 2)
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'partnerVenues.json'),
    JSON.stringify(cleanVenues, null, 2)
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'tradeListings.json'),
    JSON.stringify(cleanListings, null, 2)
  );

  console.log(
    `✅ Exported JSON seed snapshot: ${cleanTargets.length} targets, ${cleanVenues.length} venues, ${cleanListings.length} listings -> ${OUT_DIR}`
  );
}

exportSnapshot()
  .catch((err) => {
    console.error('❌ Export failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
