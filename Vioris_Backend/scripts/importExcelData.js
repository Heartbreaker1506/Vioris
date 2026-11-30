require('dotenv').config();
const path = require('path');
const XLSX = require('xlsx');
const prisma = require('../src/config/prisma');
const { toBaseUsd } = require('../src/utils/currency');

const SKU_EXCEL_PATH = path.resolve(
  __dirname,
  '../../50 SKU Vàng (Art Toys & Concert) - Vioris.xlsx'
);
const CAFE_EXCEL_PATH = path.resolve(
  __dirname,
  '../../50 Quán Cafe Đối Tác Sơ Tuyển - Vioris Fair-Meet (TP.HCM & Hà Nội).xlsx'
);

/**
 * Verified HCMC coordinates for the 8 Partner Cafes whose Excel rows state
 * "Lấy qua Place Details API" in Lat/Lng.
 */
const VERIFIED_HCMC_COORDS_BY_PLACE_ID = {
  ChIJz1DgnSEvdTER39rdX1SQ8NQ: { lat: 10.768925, lng: 106.683156 }, // The Coffee House - 86-88 Cao Thắng, Q.3
  ChIJdy__WwAvdTERPZbUS1BDL10: { lat: 10.78582, lng: 106.68691 },   // Katinat - 173 Võ Thị Sáu, Q.3
  'ChIJdy--WwAvdTERPZbUS1BDL10': { lat: 10.78582, lng: 106.68691 }, // Katinat - 173 Võ Thị Sáu, Q.3
  ChIJTQegNi8pdTER_0ijn09LsUU: { lat: 10.804858, lng: 106.716761 }, // Chidori - 66 Võ Oanh, Bình Thạnh
  ChIJ0cP2zfUpdTERC3F_njA1z6Q: { lat: 10.79989, lng: 106.68974 },  // Cheese Coffee - 47G Hoa Lan, Phú Nhuận
  ChIJR501bNwudTER3k1rzOFCzak: { lat: 10.7719, lng: 106.6678 },    // Cheese Coffee - 782 Sư Vạn Hạnh, Q.10
  ChIJPT0pE04ndTERiTYpzGCiBf8: { lat: 10.80352, lng: 106.73361 },  // The Coffee House - 57 Xuân Thủy, Thảo Điền
  ChIJYUXHpHIndTERwhC8mitmiPY: { lat: 10.80321, lng: 106.73412 },  // Phê La - 89A Xuân Thủy, Thảo Điền
  ChIJi8h_taUvdTERWKjKjpdi1MY: { lat: 10.73831, lng: 106.71282 },  // Katinat - 332 Nguyễn Thị Thập, Q.7
  'ChIJi8h-taUvdTERWKjKjpdi1MY': { lat: 10.73831, lng: 106.71282 }, // Katinat - 332 Nguyễn Thị Thập, Q.7
};

function extractHyperlinkFormula(cell) {
  if (!cell) return { value: '', url: null };
  const label = cell.v !== undefined && cell.v !== null ? String(cell.v).trim() : '';
  if (cell.f) {
    const match = String(cell.f).match(/HYPERLINK\(\s*"([^"]+)"/i);
    if (match && match[1]) {
      return { value: label, url: match[1].trim() };
    }
  }
  if (cell.l && cell.l.Target) {
    return { value: label, url: String(cell.l.Target).trim() };
  }
  return {
    value: label,
    url: label.startsWith('http') ? label : null,
  };
}

function normalizeSkuCode(cell) {
  if (!cell || cell.v === undefined || cell.v === null) return '';
  if (typeof cell.v === 'number') {
    return Math.round(cell.v).toString();
  }
  const str = String(cell.v).trim();
  if (/^\d+(\.\d+)?[eE][+-]?\d+$/.test(str)) {
    return Number(str).toFixed(0);
  }
  return str;
}

function parseRatingAndReviews(raw) {
  const text = String(raw || '').trim();
  const ratingMatch = text.match(/(\d+(?:\.\d+)?)/);
  const reviewMatch = text.match(/\(([\d,\.]+)\)/);
  const rating = ratingMatch ? Number(ratingMatch[1]) : 4.5;
  const reviewCount = reviewMatch
    ? Number(reviewMatch[1].replace(/[,\.]/g, ''))
    : null;
  return {
    rating: Number.isFinite(rating) ? rating : 4.5,
    reviewCount: Number.isFinite(reviewCount) ? reviewCount : null,
  };
}

function inferBrand(venueName) {
  const lower = venueName.toLowerCase();
  if (lower.includes('starbucks')) return 'Starbucks';
  if (lower.includes('highland')) return 'Highlands Coffee';
  if (lower.includes('the coffee house')) return 'The Coffee House';
  if (lower.includes('katinat')) return 'Katinat';
  if (lower.includes('phê la')) return 'Phê La';
  if (lower.includes('cheese coffee')) return 'Cheese Coffee';
  if (lower.includes('chidori')) return 'Chidori';
  if (lower.includes('maison marou')) return 'Maison Marou';
  if (lower.includes('all day coffee')) return 'All Day Coffee';
  if (lower.includes('cộng')) return 'Cộng Cà Phê';
  return venueName.split('-')[0].split('(')[0].trim();
}

function inferPlatformAndCountry(category, sourceLabel, targetUrl) {
  const cat = String(category || '').toLowerCase();
  const url = String(targetUrl || '').toLowerCase();
  const src = String(sourceLabel || '').toLowerCase();

  if (cat.includes('concert') || url.includes('ticketbox') || src.includes('ticketbox')) {
    return { platform: 'TICKETBOX', countryCode: 'VN' };
  }
  if (url.includes('popmart.com/gb') || url.includes('/uk/')) {
    return { platform: 'POPMART_UK', countryCode: 'UK' };
  }
  if (url.includes('popmart.com/us')) {
    return { platform: 'POPMART_US', countryCode: 'US' };
  }
  if (url.includes('popmart.com/vn') || src.includes('pop mart vn')) {
    return { platform: 'POPMART', countryCode: 'VN' };
  }
  if (cat.includes('baby three')) {
    return { platform: 'BABY_THREE', countryCode: 'VN' };
  }
  if (url.includes('popmart') || src.includes('pop mart') || cat.includes('labubu') || cat.includes('crybaby') || cat.includes('skullpanda')) {
    return { platform: 'POPMART', countryCode: 'US' };
  }
  return { platform: 'SHOPIFY', countryCode: 'VN' };
}

function extractSpuExtId(targetUrl, skuId) {
  const url = String(targetUrl || '');
  const popmartProductMatch = url.match(/popmart\.com\/[^/]+\/(?:products|pop-now\/set)\/(\d+)/i);
  if (popmartProductMatch) return popmartProductMatch[1];

  const pmSkuMatch = String(skuId || '').match(/^PM-(\d+)-/i);
  if (pmSkuMatch) return pmSkuMatch[1];

  return null;
}

function parseCafesFromExcel() {
  const wb = XLSX.readFile(CAFE_EXCEL_PATH, { cellFormula: true, cellHTML: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const range = XLSX.utils.decode_range(ws['!ref']);

  const cafes = [];
  for (let r = 2; r <= range.e.r + 1; r++) {
    const sttCell = ws[`A${r}`];
    const nameCell = ws[`D${r}`];
    if (!sttCell || !nameCell) continue;

    const sttVal = String(sttCell.v || '').trim();
    if (!sttVal || isNaN(Number(sttVal))) continue; // Skip summary row ("Tổng cộng")

    const cityRaw = String(ws[`B${r}`]?.v || '').trim();
    const district = String(ws[`C${r}`]?.v || '').trim();
    const name = String(nameCell.v || '').trim();
    const address = String(ws[`E${r}`]?.v || '').trim();
    const latRaw = ws[`F${r}`]?.v;
    const lngRaw = ws[`G${r}`]?.v;
    const googlePlaceId = String(ws[`H${r}`]?.v || '').trim() || null;
    const mapsInfo = extractHyperlinkFormula(ws[`I${r}`]);
    const { rating, reviewCount } = parseRatingAndReviews(ws[`J${r}`]?.v);
    const securityNote = String(ws[`K${r}`]?.v || '').trim() || null;
    const sourceWiki = extractHyperlinkFormula(ws[`L${r}`]);

    let latitude = Number(latRaw);
    let longitude = Number(lngRaw);
    let coordSource = 'EXCEL_NUMERIC';

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      const verified = googlePlaceId ? VERIFIED_HCMC_COORDS_BY_PLACE_ID[googlePlaceId] : null;
      if (!verified) {
        throw new Error(`Missing Lat/Lng for row ${r} (${name}, placeId=${googlePlaceId})`);
      }
      latitude = verified.lat;
      longitude = verified.lng;
      coordSource = 'PLACE_DETAILS_VERIFIED';
    }

    const normalizedCity =
      cityRaw.toUpperCase().includes('HCM') ? 'Ho Chi Minh' : 'Ha Noi';

    const amenities = [
      securityNote,
      reviewCount ? `${reviewCount.toLocaleString('en-US')} đánh giá Google Maps` : null,
      `Tọa độ: ${coordSource}`,
    ].filter(Boolean);

    cafes.push({
      name,
      brand: inferBrand(name),
      category: 'CAFE',
      address,
      district,
      city: normalizedCity,
      countryCode: 'VN',
      currency: 'VND',
      latitude: Number(latitude.toFixed(6)),
      longitude: Number(longitude.toFixed(6)),
      googlePlaceId,
      googleMapsUrl:
        mapsInfo.url ||
        (googlePlaceId
          ? `https://www.google.com/maps/place/?q=place_id:${googlePlaceId}`
          : null),
      rating,
      reviewCount,
      priceRange: '45.000đ - 120.000đ',
      openHours: '07:00 - 22:30',
      securityNote,
      imageUrl: sourceWiki.url || null,
      isPartner: true,
      commissionRate: 0.12,
      amenities,
      isActive: true,
    });
  }

  return cafes;
}

function parseSkusFromExcel() {
  const wb = XLSX.readFile(SKU_EXCEL_PATH, { cellFormula: true, cellHTML: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const range = XLSX.utils.decode_range(ws['!ref']);

  const skus = [];
  for (let r = 2; r <= range.e.r + 1; r++) {
    const sttCell = ws[`A${r}`];
    const nameCell = ws[`C${r}`];
    if (!sttCell || !nameCell) continue;

    const sttVal = String(sttCell.v || '').trim();
    if (!sttVal || isNaN(Number(sttVal))) continue; // Skip summary row ("TỔNG CỘNG")

    const category = String(ws[`B${r}`]?.v || '').trim();
    const name = String(nameCell.v || '').trim();
    const skuId = normalizeSkuCode(ws[`D${r}`]);
    const linkInfo = extractHyperlinkFormula(ws[`E${r}`]);
    const retailPriceVnd = Number(ws[`F${r}`]?.v || 0);
    const resaleRangeText = String(ws[`G${r}`]?.v || '').trim();
    const resaleRefVnd = Number(ws[`H${r}`]?.v || 0);
    const spreadPct = Number(ws[`I${r}`]?.v || 0);
    const imageInfo = extractHyperlinkFormula(ws[`J${r}`]);
    const referenceInfo = extractHyperlinkFormula(ws[`K${r}`]);

    const targetUrl =
      linkInfo.url ||
      `https://www.popmart.com/us/search/${encodeURIComponent(name)}`;
    const { platform, countryCode } = inferPlatformAndCountry(
      category,
      linkInfo.value,
      targetUrl
    );
    const basePriceUsd = toBaseUsd(retailPriceVnd, 'VND');
    const spuExtId = extractSpuExtId(targetUrl, skuId);

    skus.push({
      name,
      category,
      platform,
      countryCode,
      spuExtId,
      skuId,
      targetUrl,
      imageUrl: imageInfo.url || null,
      price: basePriceUsd,
      basePriceUsd,
      currency: 'USD',
      retailPriceVnd,
      resaleRefVnd,
      sourceChannel: linkInfo.value || referenceInfo.value || platform,
      stockStatus: 'OUT_OF_STOCK',
      availableBoxes: 0,
      checkIntervalSec: platform.startsWith('POPMART') ? 15 : 30,
      isActive: true,
      metadata: {
        stt: Number(sttVal),
        sourceLabel: linkInfo.value,
        referenceSource: referenceInfo.value,
        referenceUrl: referenceInfo.url,
        resaleRangeText,
        spreadRatio: Number(spreadPct.toFixed(4)),
      },
    });
  }

  return skus;
}

async function importAllRealData() {
  console.log('📊 Reading Excel datasets...');
  const cafes = parseCafesFromExcel();
  const skus = parseSkusFromExcel();
  console.log(`   - Parsed ${skus.length} SKUs from 50 SKU Vàng`);
  console.log(`   - Parsed ${cafes.length} Cafes from 50 Quán Cafe Fair-Meet`);

  if (skus.length !== 50 || cafes.length !== 50) {
    throw new Error(`Expected 50 SKUs and 50 Cafes, got ${skus.length} SKUs and ${cafes.length} Cafes`);
  }

  console.log('🧹 Clearing legacy sample data...');
  await prisma.meetupBooking.deleteMany({});
  await prisma.tradeListing.deleteMany({});
  await prisma.dropAlertLog.deleteMany({});
  await prisma.smartQueue.deleteMany({});
  await prisma.creditTransaction.deleteMany({});
  await prisma.scarcityTarget.deleteMany({});
  await prisma.partnerVenue.deleteMany({});

  console.log('👥 Ensuring baseline Collector/Buyer/Seller accounts...');
  const vipUser = await prisma.user.upsert({
    where: { email: 'vip.hunter@vioris.io' },
    update: { credits: 500, countryCode: 'VN', preferredCurrency: 'USD', isActive: true },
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
  });

  const memberUser = await prisma.user.upsert({
    where: { email: 'member@vioris.io' },
    update: { credits: 150, countryCode: 'VN', preferredCurrency: 'VND', isActive: true },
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
  });

  const ukSellerUser = await prisma.user.upsert({
    where: { email: 'london.trader@vioris.io' },
    update: { credits: 250, countryCode: 'UK', preferredCurrency: 'GBP', isActive: true },
    create: {
      email: 'london.trader@vioris.io',
      fullName: 'Hoàng Nam (Global Trader)',
      phone: '0903888999',
      tier: 'PRO',
      credits: 250,
      countryCode: 'UK',
      preferredCurrency: 'GBP',
      defaultLat: 10.7715,
      defaultLng: 106.6675,
    },
  });

  console.log('☕ Inserting 50 Partner Cafes...');
  await prisma.partnerVenue.createMany({ data: cafes });

  console.log('🎁 Inserting 50 Golden SKUs (normalized to USD base)...');
  const createdTargets = [];
  for (const sku of skus) {
    const created = await prisma.scarcityTarget.create({
      data: {
        ...sku,
        userId: vipUser.id,
      },
    });
    createdTargets.push(created);
  }

  // Seed initial SmartQueue, DropAlertLog, CreditTransactions, and C2C TradeListings
  await prisma.smartQueue.createMany({
    data: [
      {
        userId: vipUser.id,
        targetId: createdTargets[0].id,
        priorityScore: 150,
        creditsStaked: 50,
        position: 1,
        status: 'WAITING',
        autoReserve: true,
      },
      {
        userId: memberUser.id,
        targetId: createdTargets[0].id,
        priorityScore: 20,
        creditsStaked: 10,
        position: 2,
        status: 'WAITING',
        autoReserve: false,
      },
    ],
  });

  await prisma.dropAlertLog.create({
    data: {
      targetId: createdTargets[0].id,
      userId: vipUser.id,
      alertType: 'BOX_AVAILABLE',
      channel: 'PUSH',
      title: `🎁 ${createdTargets[0].name} sẵn sàng theo dõi!`,
      message: 'Đã đồng bộ 50 SKU Vàng từ Excel và kích hoạt giám sát US/UK/VN.',
      checkoutUrl: createdTargets[0].targetUrl,
      status: 'SENT',
      payload: { skuId: createdTargets[0].skuId, basePriceUsd: Number(createdTargets[0].basePriceUsd) },
    },
  });

  await prisma.creditTransaction.createMany({
    data: [
      {
        userId: vipUser.id,
        amount: 500,
        balanceAfter: 500,
        type: 'TOPUP',
        currency: 'VND',
        amountFiat: 500000,
        description: 'Số dư khởi tạo ví VIP Collector (500 Credits)',
      },
      {
        userId: memberUser.id,
        amount: 150,
        balanceAfter: 150,
        type: 'TOPUP',
        currency: 'VND',
        amountFiat: 150000,
        description: 'Số dư khởi tạo ví Member (150 Credits)',
      },
      {
        userId: ukSellerUser.id,
        amount: 250,
        balanceAfter: 250,
        type: 'TOPUP',
        currency: 'GBP',
        amountFiat: 15,
        description: 'Số dư khởi tạo ví Global Trader (250 Credits)',
      },
    ],
  });

  const macaronTarget = createdTargets[0];
  const crybabyTarget = createdTargets[18];
  const ticketTarget = createdTargets[45];

  await prisma.tradeListing.createMany({
    data: [
      {
        sellerId: vipUser.id,
        targetId: macaronTarget.id,
        title: 'Pass / Trade Labubu Exciting Macaron Seal Hãng',
        description: 'Nguyên seal check card, ưu tiên giao dịch trực tiếp Fair-Meet tại TP.HCM.',
        listingType: 'BOTH',
        condition: 'SEALED',
        basePriceUsd: toBaseUsd(490000, 'VND'),
        originalAmount: 490000,
        currency: 'VND',
        countryCode: 'VN',
        wantedNote: 'Đổi ngang Crybaby Crying Again hoặc bán 490k',
        meetupLat: 10.7725,
        meetupLng: 106.698,
        status: 'ACTIVE',
      },
      {
        sellerId: ukSellerUser.id,
        targetId: crybabyTarget.id,
        title: 'CRYBABY Crying Again Plush (UK Import - Sealed)',
        description: 'Order trực tiếp PopMart UK, đang có sẵn tại Quận 10.',
        listingType: 'SELL',
        condition: 'SEALED',
        basePriceUsd: 24.5,
        originalAmount: 19.29,
        currency: 'GBP',
        countryCode: 'UK',
        meetupLat: 10.7715,
        meetupLng: 106.6675,
        status: 'ACTIVE',
      },
      {
        sellerId: memberUser.id,
        targetId: ticketTarget.id,
        title: 'Nhượng cặp vé Concert ATSH - SVIP',
        description: 'Giao dịch trực tiếp check app Ticketbox tại quán cafe đối tác có bảo vệ.',
        listingType: 'SELL',
        condition: 'TICKET_TRANSFER',
        basePriceUsd: toBaseUsd(5500000, 'VND'),
        originalAmount: 5500000,
        currency: 'VND',
        countryCode: 'VN',
        meetupLat: 10.7992,
        meetupLng: 106.6852,
        status: 'ACTIVE',
      },
    ],
  });

  console.log('✅ Imported 50 SKUs, 50 Cafes, 3 Users, and 3 C2C TradeListings successfully!');
  return {
    skuCount: createdTargets.length,
    cafeCount: cafes.length,
    users: [vipUser.id, memberUser.id, ukSellerUser.id],
  };
}

if (require.main === module) {
  importAllRealData()
    .catch((err) => {
      console.error('❌ Excel import failed:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

module.exports = {
  importAllRealData,
  parseCafesFromExcel,
  parseSkusFromExcel,
};

