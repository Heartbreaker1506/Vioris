require('dotenv').config();
const path = require('path');
const XLSX = require('xlsx');
const prisma = require('../src/config/prisma');

const SAFE_HUBS_EXCEL_PATH = path.resolve(
  __dirname,
  '../../20 Safe Exchange Hubs US-UK.xlsx'
);
const C2C_LISTINGS_EXCEL_PATH = path.resolve(
  __dirname,
  '../../20_Tin_Dang_C2C_Mau_Vioris.xlsx'
);

function extractHyperlinkOrUrl(cell) {
  if (!cell) return null;
  if (cell.f) {
    const m = String(cell.f).match(/HYPERLINK\(\s*"([^"]+)"/i);
    if (m && m[1]) return m[1].trim();
  }
  if (cell.l && cell.l.Target) {
    return String(cell.l.Target).trim();
  }
  const val = cell.v !== undefined && cell.v !== null ? String(cell.v).trim() : '';
  return val.startsWith('http') ? val : null;
}

function parseRatingAndReviews(raw) {
  const text = String(raw || '').trim();
  const ratingMatch = text.match(/(\d+(?:\.\d+)?)/);
  const reviewMatch = text.match(/\(([\d,\.]+)\)/);
  const rating = ratingMatch ? Number(ratingMatch[1]) : 4.3;
  const reviewCount = reviewMatch
    ? Number(reviewMatch[1].replace(/[,\.]/g, ''))
    : null;
  return {
    rating: Number.isFinite(rating) ? rating : 4.3,
    reviewCount: Number.isFinite(reviewCount) ? reviewCount : null,
  };
}

function inferHubBrand(name) {
  const lower = String(name || '').toLowerCase();
  if (lower.includes('starbucks')) return 'Starbucks';
  if (lower.includes('blue bottle')) return 'Blue Bottle Coffee';
  if (lower.includes('ralph')) return "Ralph's Coffee";
  if (lower.includes('urth')) return 'Urth Caffe';
  if (lower.includes('watchhouse')) return 'WatchHouse';
  if (lower.includes('monmouth')) return 'Monmouth Coffee';
  if (lower.includes('blank street')) return 'Blank Street Coffee';
  if (lower.includes('kiss the hippo')) return 'Kiss the Hippo';
  return String(name).split('(')[0].trim();
}

function parseSafeHubsFromExcel() {
  const wb = XLSX.readFile(SAFE_HUBS_EXCEL_PATH, { cellFormula: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const range = XLSX.utils.decode_range(ws['!ref']);

  const hubs = [];
  for (let r = 2; r <= range.e.r + 1; r++) {
    const sttRaw = ws[`A${r}`]?.v;
    if (sttRaw === undefined || sttRaw === null || isNaN(Number(sttRaw))) {
      continue; // Skip header or summary row ("TỔNG")
    }

    const cityRaw = String(ws[`B${r}`]?.v || '').trim();
    const district = String(ws[`C${r}`]?.v || '').trim();
    const name = String(ws[`D${r}`]?.v || '').trim();
    const address = String(ws[`E${r}`]?.v || '').trim();
    const latitude = Number(ws[`F${r}`]?.v);
    const longitude = Number(ws[`G${r}`]?.v);
    const googlePlaceId = String(ws[`H${r}`]?.v || '').trim() || null;
    const mapsUrl =
      extractHyperlinkOrUrl(ws[`I${r}`]) ||
      (googlePlaceId
        ? `https://www.google.com/maps/place/?q=place_id:${googlePlaceId}`
        : null);
    const { rating, reviewCount } = parseRatingAndReviews(ws[`J${r}`]?.v);
    const securityNote = String(ws[`K${r}`]?.v || '').trim() || null;
    const coordSourceUrl = extractHyperlinkOrUrl(ws[`L${r}`]);

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new Error(`Invalid Lat/Lng on Safe Hub row ${r}: ${name}`);
    }

    const isUK = cityRaw.includes('(UK)') || cityRaw.toLowerCase().includes('london');
    const countryCode = isUK ? 'UK' : 'US';
    const currency = isUK ? 'GBP' : 'USD';
    const cleanCity = cityRaw.replace(/\s*\((US|UK)\)\s*/gi, '').trim();

    hubs.push({
      name,
      brand: inferHubBrand(name),
      category: 'CAFE',
      address,
      district,
      city: cleanCity,
      countryCode,
      currency,
      latitude: Number(latitude.toFixed(6)),
      longitude: Number(longitude.toFixed(6)),
      googlePlaceId,
      googleMapsUrl: mapsUrl,
      rating,
      reviewCount,
      priceRange: isUK ? '£4 - £10' : '$5 - $12',
      openHours: '07:00 - 22:00',
      securityNote,
      imageUrl: coordSourceUrl || null,
      isPartner: true,
      commissionRate: 0.12,
      amenities: [
        securityNote,
        reviewCount ? `${reviewCount.toLocaleString('en-US')} Google Maps reviews` : null,
        `Safe Exchange Hub (${countryCode})`,
      ].filter(Boolean),
      isActive: true,
    });
  }

  return hubs;
}

function mapListingType(rawType, title) {
  const lowerType = String(rawType || '').toLowerCase();
  const lowerTitle = String(title || '').toLowerCase();
  if (lowerTitle.includes('trade/pass') || lowerTitle.includes('wtt/wts')) {
    return 'BOTH';
  }
  if (lowerType.includes('trade') || lowerType.includes('đổi')) {
    return 'TRADE';
  }
  return 'SELL';
}

function mapCondition(rawCondition) {
  const lower = String(rawCondition || '').toLowerCase();
  if (
    lower.includes('ticket') ||
    lower.includes('transfer') ||
    lower.includes('axs')
  ) {
    return 'TICKET_TRANSFER';
  }
  if (lower.includes('new full seal')) return 'SEALED';
  if (lower.includes('check card') || lower.includes('unseal') || lower.includes('like new')) {
    return 'OPENED_BOX';
  }
  return 'SEALED';
}

function mapCountryFromMarket(market) {
  const upper = String(market || '').toUpperCase();
  if (upper.startsWith('UK')) return 'UK';
  if (upper.startsWith('US')) return 'US';
  return 'VN';
}

function matchVenueForSuggestedHub(suggestedName, allVenues) {
  if (!suggestedName) return null;
  const cleanSuggested = String(suggestedName)
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9\u00C0-\u024f\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = cleanSuggested.split(' ').filter((w) => w.length >= 3);
  let bestMatch = null;
  let bestScore = 0;

  for (const v of allVenues) {
    const vName = v.name.toLowerCase();
    const vAddr = v.address.toLowerCase();
    let score = 0;
    for (const w of words) {
      if (vName.includes(w)) score += 2;
      else if (vAddr.includes(w)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestMatch = v;
    }
  }

  return bestScore >= 2 ? bestMatch : null;
}

function parseC2cListingsFromExcel() {
  const wb = XLSX.readFile(C2C_LISTINGS_EXCEL_PATH, { cellFormula: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const range = XLSX.utils.decode_range(ws['!ref']);

  const rows = [];
  for (let r = 2; r <= range.e.r + 1; r++) {
    const listingCode = String(ws[`A${r}`]?.v || '').trim();
    if (!listingCode.startsWith('C2C-')) {
      continue; // Skip header & summary row ("TỔNG / TB")
    }

    const rawType = String(ws[`B${r}`]?.v || '').trim();
    const category = String(ws[`C${r}`]?.v || '').trim();
    const market = String(ws[`D${r}`]?.v || '').trim();
    const refSku = String(ws[`E${r}`]?.v || '').trim();
    const title = String(ws[`F${r}`]?.v || '').trim();
    const description = String(ws[`G${r}`]?.v || '').trim();
    const rawCondition = String(ws[`H${r}`]?.v || '').trim();
    const currency = String(ws[`I${r}`]?.v || 'USD').trim().toUpperCase();
    const priceUsd = Number(ws[`J${r}`]?.v || 0);
    const priceGbp = Number(ws[`K${r}`]?.v || 0);
    const priceVnd = Number(ws[`L${r}`]?.v || 0);
    const suggestedHub = String(ws[`M${r}`]?.v || '').trim();

    let originalAmount = priceUsd;
    if (currency === 'GBP') originalAmount = priceGbp;
    else if (currency === 'VND') originalAmount = priceVnd;

    rows.push({
      listingCode,
      rawType,
      category,
      market,
      refSku,
      title,
      description,
      rawCondition,
      listingType: mapListingType(rawType, title),
      condition: mapCondition(rawCondition),
      currency: ['USD', 'GBP', 'VND'].includes(currency) ? currency : 'USD',
      countryCode: mapCountryFromMarket(market),
      basePriceUsd: Number(priceUsd.toFixed(2)),
      originalAmount,
      suggestedHub,
    });
  }

  return rows;
}

async function importUsUkHubsAndC2cListings() {
  console.log('📊 Reading 20 Safe Exchange Hubs US-UK & 20 C2C Sample Listings...');
  const hubs = parseSafeHubsFromExcel();
  const c2cRows = parseC2cListingsFromExcel();

  console.log(`   - Parsed ${hubs.length} Safe Exchange Hubs (US/UK)`);
  console.log(`   - Parsed ${c2cRows.length} C2C Sample Listings`);

  if (hubs.length !== 20 || c2cRows.length !== 20) {
    throw new Error(`Expected 20 hubs & 20 listings, got ${hubs.length} hubs & ${c2cRows.length} listings`);
  }

  // 1. Upsert 20 Safe Exchange Hubs into partner_venues (preserving the 50 VN cafes)
  console.log('📍 Upserting 20 US/UK Safe Exchange Hubs into partner_venues...');
  for (const hub of hubs) {
    await prisma.partnerVenue.upsert({
      where: { googlePlaceId: hub.googlePlaceId },
      update: hub,
      create: hub,
    });
  }

  // 2. Ensure regional seller accounts (VN, UK, US) exist with sufficient credits
  const [vnVipUser, vnMemberUser, ukSellerUser] = await Promise.all([
    prisma.user.upsert({
      where: { email: 'vip.hunter@vioris.io' },
      update: {},
      create: {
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
    }),
    prisma.user.upsert({
      where: { email: 'member@vioris.io' },
      update: {},
      create: {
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
    }),
    prisma.user.upsert({
      where: { email: 'london.trader@vioris.io' },
      update: {},
      create: {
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
    }),
  ]);

  const usSellerUser = await prisma.user.upsert({
    where: { email: 'nyc.collector@vioris.io' },
    update: { credits: 300, countryCode: 'US', preferredCurrency: 'USD', isActive: true },
    create: {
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
  });

  // 3. Load all ScarcityTargets and PartnerVenues for SKU & Safe Hub matching
  const [allTargets, allVenues] = await Promise.all([
    prisma.scarcityTarget.findMany({ select: { id: true, skuId: true } }),
    prisma.partnerVenue.findMany({ where: { isActive: true } }),
  ]);

  const targetBySku = new Map();
  for (const t of allTargets) {
    if (t.skuId) targetBySku.set(t.skuId.toUpperCase(), t.id);
  }

  // 4. Replace previous sample C2C TradeListings with the 20 real Excel C2C Listings
  console.log('🛒 Replacing sample trade_listings with 20 real C2C listings...');
  await prisma.meetupBooking.deleteMany({});
  await prisma.tradeListing.deleteMany({});

  let vnToggle = 0;
  for (const item of c2cRows) {
    let sellerId = vnVipUser.id;
    if (item.countryCode === 'UK') {
      sellerId = ukSellerUser.id;
    } else if (item.countryCode === 'US') {
      sellerId = usSellerUser.id;
    } else {
      sellerId = vnToggle % 2 === 0 ? vnVipUser.id : vnMemberUser.id;
      vnToggle++;
    }

    const matchedTargetId = targetBySku.get(item.refSku.toUpperCase()) || null;
    const matchedVenue = matchVenueForSuggestedHub(item.suggestedHub, allVenues);

    await prisma.tradeListing.create({
      data: {
        sellerId,
        targetId: matchedTargetId,
        title: item.title,
        description: `${item.description}\n\n[Mã tin: ${item.listingCode} | Thị trường: ${item.market} | Tình trạng: ${item.rawCondition} | Điểm hẹn đề xuất: ${item.suggestedHub}]`,
        listingType: item.listingType,
        condition: item.condition,
        basePriceUsd: item.basePriceUsd,
        originalAmount: item.originalAmount,
        currency: item.currency,
        countryCode: item.countryCode,
        wantedNote:
          item.listingType !== 'SELL'
            ? `${item.rawCondition} — Điểm hẹn đề xuất: ${item.suggestedHub}`
            : `Điểm hẹn đề xuất: ${item.suggestedHub}`,
        meetupLat: matchedVenue ? matchedVenue.latitude : null,
        meetupLng: matchedVenue ? matchedVenue.longitude : null,
        status: 'ACTIVE',
      },
    });
  }

  const [totalVenues, vnVenues, usVenues, ukVenues, totalListings] = await Promise.all([
    prisma.partnerVenue.count(),
    prisma.partnerVenue.count({ where: { countryCode: 'VN' } }),
    prisma.partnerVenue.count({ where: { countryCode: 'US' } }),
    prisma.partnerVenue.count({ where: { countryCode: 'UK' } }),
    prisma.tradeListing.count(),
  ]);

  console.log('✅ Done!');
  console.log(`   - PartnerVenues : ${totalVenues} total (VN: ${vnVenues}, US: ${usVenues}, UK: ${ukVenues})`);
  console.log(`   - TradeListings : ${totalListings} active C2C listings`);
}

if (require.main === module) {
  importUsUkHubsAndC2cListings()
    .catch((err) => {
      console.error('❌ Import failed:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

module.exports = {
  importUsUkHubsAndC2cListings,
};
