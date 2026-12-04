const prisma = require('../config/prisma');
const {
  normalizeCurrency,
  normalizeCountryCode,
  toBaseUsd,
  fromBaseUsd,
  buildPriceBreakdown,
} = require('../utils/currency');

function formatListing(listing, displayCurrency = 'USD') {
  const targetCurrency = normalizeCurrency(displayCurrency, 'USD');
  const basePriceUsd = Number(listing.basePriceUsd);
  return {
    ...listing,
    basePriceUsd,
    originalAmount: Number(listing.originalAmount),
    displayCurrency: targetCurrency,
    displayAmount: fromBaseUsd(basePriceUsd, targetCurrency),
    priceBreakdown: buildPriceBreakdown(basePriceUsd),
  };
}

async function listTradeListings(filters = {}) {
  const where = {};
  if (filters.status) {
    where.status = String(filters.status).toUpperCase();
  } else {
    where.status = 'ACTIVE';
  }
  if (filters.countryCode) {
    where.countryCode = normalizeCountryCode(filters.countryCode);
  }
  if (filters.listingType) {
    where.listingType = String(filters.listingType).toUpperCase();
  }
  if (filters.sellerId) {
    where.sellerId = String(filters.sellerId);
  }
  if (filters.targetId) {
    where.targetId = String(filters.targetId);
  }

  const displayCurrency = normalizeCurrency(filters.currency, 'USD');

  const listings = await prisma.tradeListing.findMany({
    where,
    include: {
      seller: {
        select: {
          id: true,
          fullName: true,
          tier: true,
          countryCode: true,
        },
      },
      target: {
        select: {
          id: true,
          name: true,
          category: true,
          skuId: true,
          imageUrl: true,
          basePriceUsd: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return listings.map((item) => formatListing(item, displayCurrency));
}

async function createTradeListing(payload = {}) {
  const {
    sellerId,
    targetId,
    title,
    description,
    listingType = 'SELL',
    condition = 'SEALED',
    price,
    amount,
    currency = 'USD',
    countryCode = 'VN',
    wantedNote,
    images,
    meetupLat,
    meetupLng,
  } = payload;

  if (!sellerId || !title) {
    const err = new Error('sellerId and title are required');
    err.statusCode = 400;
    throw err;
  }

  const seller = await prisma.user.findUnique({ where: { id: sellerId } });
  if (!seller) {
    const err = new Error('Seller account not found');
    err.statusCode = 404;
    throw err;
  }

  const normCurrency = normalizeCurrency(currency, 'USD');
  const normCountry = normalizeCountryCode(countryCode, seller.countryCode || 'VN');
  const rawPrice = Number(price !== undefined ? price : amount || 0);
  if (!Number.isFinite(rawPrice) || rawPrice < 0) {
    const err = new Error('Invalid listing price');
    err.statusCode = 400;
    throw err;
  }

  const basePriceUsd = toBaseUsd(rawPrice, normCurrency);

  const created = await prisma.tradeListing.create({
    data: {
      sellerId,
      targetId: targetId || null,
      title: String(title).trim(),
      description: description ? String(description).trim() : null,
      listingType: String(listingType).toUpperCase(),
      condition: String(condition).toUpperCase(),
      basePriceUsd,
      originalAmount: rawPrice,
      currency: normCurrency,
      countryCode: normCountry,
      wantedNote: wantedNote ? String(wantedNote).trim() : null,
      images: Array.isArray(images) ? images : null,
      meetupLat: meetupLat !== undefined ? Number(meetupLat) : seller.defaultLat,
      meetupLng: meetupLng !== undefined ? Number(meetupLng) : seller.defaultLng,
      status: 'ACTIVE',
    },
    include: {
      seller: {
        select: { id: true, fullName: true, tier: true, countryCode: true },
      },
      target: {
        select: { id: true, name: true, skuId: true, category: true },
      },
    },
  });

  return formatListing(created, normCurrency);
}

async function getTradeListingById(id, displayCurrency = 'USD') {
  const listing = await prisma.tradeListing.findUnique({
    where: { id },
    include: {
      seller: {
        select: {
          id: true,
          fullName: true,
          tier: true,
          countryCode: true,
        },
      },
      target: true,
      meetupBookings: {
        select: {
          id: true,
          venueId: true,
          scheduledAt: true,
          escrowStatus: true,
          fairnessScore: true,
          googleMapsUrl: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      },
    },
  });

  if (!listing) {
    const err = new Error('Trade listing not found');
    err.statusCode = 404;
    throw err;
  }

  return formatListing(listing, displayCurrency);
}

module.exports = {
  listTradeListings,
  createTradeListing,
  getTradeListingById,
};

