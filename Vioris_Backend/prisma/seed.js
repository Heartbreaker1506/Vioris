const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const POPMART_SETS = [
  {
    name: 'THE MONSTERS - Exciting Macaron Vinyl Face Blind Box',
    platform: 'POPMART',
    spuExtId: '40',
    skuId: 'PM-LABUBU-MACARON-40',
    targetUrl: 'https://www.popmart.com/us/pop-now/set/40',
    imageUrl: 'https://prod-eurasian-res.popmart.com/default/20231026_143418_541982____1_____1200x1200.jpg',
    price: 17.99,
    currency: 'USD',
    stockStatus: 'OUT_OF_STOCK',
    availableBoxes: 0,
    checkIntervalSec: 15,
  },
  {
    name: 'THE MONSTERS - Big Into Energy Series Blind Box',
    platform: 'POPMART',
    spuExtId: '195',
    skuId: 'PM-LABUBU-ENERGY-195',
    targetUrl: 'https://www.popmart.com/us/pop-now/set/195',
    imageUrl: 'https://prod-eurasian-res.popmart.com/default/20250418_101500_195____1_____1200x1200.jpg',
    price: 21.99,
    currency: 'USD',
    stockStatus: 'OUT_OF_STOCK',
    availableBoxes: 0,
    checkIntervalSec: 15,
  },
  {
    name: 'League of Legends Arcane Series Figures Blind Box',
    platform: 'POPMART',
    spuExtId: '209',
    skuId: 'PM-ARCANE-209',
    targetUrl: 'https://www.popmart.com/us/pop-now/set/209',
    imageUrl: 'https://prod-eurasian-res.popmart.com/default/20250420_112233_209____1_____1200x1200.jpg',
    price: 19.99,
    currency: 'USD',
    stockStatus: 'OUT_OF_STOCK',
    availableBoxes: 0,
    checkIntervalSec: 20,
  },
  {
    name: 'THE MONSTERS COCA-COLA Series Vinyl Face Blind Box',
    platform: 'POPMART',
    spuExtId: '171',
    skuId: 'PM-LABUBU-COCACOLA-171',
    targetUrl: 'https://www.popmart.com/us/pop-now/set/171',
    imageUrl: 'https://prod-eurasian-res.popmart.com/default/20241215_101010_171____1_____1200x1200.jpg',
    price: 21.99,
    currency: 'USD',
    stockStatus: 'OUT_OF_STOCK',
    availableBoxes: 0,
    checkIntervalSec: 20,
  },
  {
    name: 'CRYBABY Hug You Series Plush Blind Box',
    platform: 'POPMART',
    spuExtId: '220',
    skuId: 'PM-CRYBABY-HUGYOU-220',
    targetUrl: 'https://www.popmart.com/us/pop-now/set/220',
    imageUrl: 'https://prod-eurasian-res.popmart.com/default/20250501_090909_220____1_____1200x1200.jpg',
    price: 19.99,
    currency: 'USD',
    stockStatus: 'OUT_OF_STOCK',
    availableBoxes: 0,
    checkIntervalSec: 30,
  },
];

const PARTNER_VENUES = [
  {
    name: 'The Coffee House Signature - Phạm Ngọc Thạch',
    brand: 'The Coffee House',
    category: 'CAFE',
    address: '19B Phạm Ngọc Thạch, Phường Võ Thị Sáu, Quận 3, TP.HCM',
    district: 'Quận 3',
    city: 'Ho Chi Minh',
    latitude: 10.7846,
    longitude: 106.6953,
    rating: 4.8,
    priceRange: '55.000đ - 95.000đ',
    openHours: '07:00 - 22:00',
    isPartner: true,
    commissionRate: 0.12,
    amenities: ['Wifi tốc độ cao', 'Máy lạnh', 'Chỗ đậu xe rộng', 'Bàn nhóm 4-8 người'],
  },
  {
    name: 'Every Half Coffee Roasters - Tú Xương',
    brand: 'Every Half',
    category: 'CAFE',
    address: '6E Tú Xương, Phường Võ Thị Sáu, Quận 3, TP.HCM',
    district: 'Quận 3',
    city: 'Ho Chi Minh',
    latitude: 10.7798,
    longitude: 106.6881,
    rating: 4.9,
    priceRange: '60.000đ - 110.000đ',
    openHours: '07:00 - 21:30',
    isPartner: true,
    commissionRate: 0.15,
    amenities: ['Specialty Coffee', 'Không gian yên tĩnh', 'Ổ cắm điện mọi bàn'],
  },
  {
    name: 'Starbucks Reserve - Hàn Thuyên',
    brand: 'Starbucks',
    category: 'CAFE',
    address: '11-13 Hàn Thuyên, Phường Bến Nghé, Quận 1, TP.HCM',
    district: 'Quận 1',
    city: 'Ho Chi Minh',
    latitude: 10.7793,
    longitude: 106.6987,
    rating: 4.7,
    priceRange: '75.000đ - 140.000đ',
    openHours: '06:30 - 22:30',
    isPartner: true,
    commissionRate: 0.10,
    amenities: ['Trung tâm Quận 1', 'View công viên 30/4', 'Bàn họp nhóm'],
  },
  {
    name: 'Phê La - Hồ Tùng Mậu',
    brand: 'Phê La',
    category: 'CAFE',
    address: '115 Hồ Tùng Mậu, Phường Bến Nghé, Quận 1, TP.HCM',
    district: 'Quận 1',
    city: 'Ho Chi Minh',
    latitude: 10.7721,
    longitude: 106.7037,
    rating: 4.7,
    priceRange: '55.000đ - 85.000đ',
    openHours: '07:00 - 22:45',
    isPartner: true,
    commissionRate: 0.12,
    amenities: ['Trà Ô Long đặc sản', 'Concept cắm trại', 'Gần phố đi bộ Nguyễn Huệ'],
  },
  {
    name: 'Katinat Saigon Kafe - Đồng Khởi',
    brand: 'Katinat',
    category: 'CAFE',
    address: '91 Đồng Khởi, Phường Bến Nghé, Quận 1, TP.HCM',
    district: 'Quận 1',
    city: 'Ho Chi Minh',
    latitude: 10.7764,
    longitude: 106.7033,
    rating: 4.6,
    priceRange: '50.000đ - 85.000đ',
    openHours: '07:00 - 23:00',
    isPartner: true,
    commissionRate: 0.11,
    amenities: ['Góc ban công đẹp', 'Mở cửa khuya', 'Thuận tiện giao lưu'],
  },
  {
    name: 'Cộng Cà Phê - Tân Định (Hai Bà Trưng)',
    brand: 'Cộng Cà Phê',
    category: 'CAFE',
    address: '274 Hai Bà Trưng, Phường Tân Định, Quận 1, TP.HCM',
    district: 'Quận 1',
    city: 'Ho Chi Minh',
    latitude: 10.7894,
    longitude: 106.6901,
    rating: 4.7,
    priceRange: '45.000đ - 75.000đ',
    openHours: '07:00 - 23:00',
    isPartner: true,
    commissionRate: 0.12,
    amenities: ['View Nhà thờ Tân Định', 'Cốt dừa cốm xanh', 'Không gian 3 tầng'],
  },
  {
    name: 'Cheese Coffee - Sư Vạn Hạnh',
    brand: 'Cheese Coffee',
    category: 'CAFE',
    address: '782 Sư Vạn Hạnh, Phường 12, Quận 10, TP.HCM',
    district: 'Quận 10',
    city: 'Ho Chi Minh',
    latitude: 10.7719,
    longitude: 106.6678,
    rating: 4.7,
    priceRange: '50.000đ - 85.000đ',
    openHours: '07:00 - 22:30',
    isPartner: true,
    commissionRate: 0.13,
    amenities: ['Không gian Châu Âu', 'Bàn dài học nhóm', 'Gần Vạn Hạnh Mall'],
  },
  {
    name: 'Bosgaurus Coffee Roasters - Saigon Pearl',
    brand: 'Bosgaurus',
    category: 'CAFE',
    address: '92 Nguyễn Hữu Cảnh, Phường 22, Quận Bình Thạnh, TP.HCM',
    district: 'Bình Thạnh',
    city: 'Ho Chi Minh',
    latitude: 10.7905,
    longitude: 106.7186,
    rating: 4.8,
    priceRange: '70.000đ - 130.000đ',
    openHours: '07:30 - 21:00',
    isPartner: true,
    commissionRate: 0.14,
    amenities: ['View sông Sài Gòn', 'Không gian kính sang trọng', 'Đậu ô tô thoải mái'],
  },
  {
    name: '2PM Coffee - Phan Xích Long',
    brand: '2PM Coffee',
    category: 'CAFE',
    address: '135/39 Nguyễn Hữu Cảnh / Phan Xích Long, Phú Nhuận, TP.HCM',
    district: 'Phú Nhuận',
    city: 'Ho Chi Minh',
    latitude: 10.7981,
    longitude: 106.6869,
    rating: 4.6,
    priceRange: '45.000đ - 75.000đ',
    openHours: '07:00 - 22:30',
    isPartner: true,
    commissionRate: 0.12,
    amenities: ['Sân thượng thoáng mát', 'Phù hợp họp nhóm', 'Wifi mạnh'],
  },
  {
    name: 'Okkio Caffe - Thảo Điền (Xuân Thủy)',
    brand: 'Okkio Caffe',
    category: 'CAFE',
    address: '110 Xuân Thủy, Thảo Điền, TP. Thủ Đức, TP.HCM',
    district: 'Thủ Đức',
    city: 'Ho Chi Minh',
    latitude: 10.8034,
    longitude: 106.7331,
    rating: 4.8,
    priceRange: '65.000đ - 115.000đ',
    openHours: '07:30 - 21:30',
    isPartner: true,
    commissionRate: 0.14,
    amenities: ['Diseño Retro', 'Brunch & Specialty Coffee', 'Khu Thảo Điền'],
  },
  {
    name: 'Cộng Cà Phê - Nhà Thờ Lớn Hà Nội',
    brand: 'Cộng Cà Phê',
    category: 'CAFE',
    address: '27 Nhà Thờ, Phường Hàng Trống, Quận Hoàn Kiếm, Hà Nội',
    district: 'Hoàn Kiếm',
    city: 'Ha Noi',
    latitude: 21.0288,
    longitude: 105.8490,
    rating: 4.8,
    priceRange: '45.000đ - 75.000đ',
    openHours: '07:00 - 23:00',
    isPartner: true,
    commissionRate: 0.12,
    amenities: ['View Nhà Thờ Lớn', 'Trung tâm Hoàn Kiếm', 'Ban công tầng 2'],
  },
  {
    name: 'All Day Coffee - Quang Trung',
    brand: 'All Day Coffee',
    category: 'CAFE',
    address: '55 Hàng Bún / 37 Quang Trung, Quận Hoàn Kiếm, Hà Nội',
    district: 'Hoàn Kiếm',
    city: 'Ha Noi',
    latitude: 21.0226,
    longitude: 105.8482,
    rating: 4.8,
    priceRange: '55.000đ - 95.000đ',
    openHours: '07:00 - 23:00',
    isPartner: true,
    commissionRate: 0.13,
    amenities: ['Mặt tiền cổ điển', 'Cà phê trứng đặc sản', 'Bàn nhóm rộng'],
  },
];

async function main() {
  console.log('🌱 Starting Vioris database seed...');

  // 1. Seed Users
  const vipUser = await prisma.user.upsert({
    where: { email: 'vip.hunter@vioris.io' },
    update: {},
    create: {
      email: 'vip.hunter@vioris.io',
      fullName: 'Minh Quân (VIP Collector)',
      phone: '0909123456',
      tier: 'VIP',
      credits: 500,
      defaultLat: 10.7769,
      defaultLng: 106.7009,
    },
  });

  const freeUser = await prisma.user.upsert({
    where: { email: 'member@vioris.io' },
    update: {},
    create: {
      email: 'member@vioris.io',
      fullName: 'Lan Anh (PopMart Fan)',
      phone: '0918234567',
      tier: 'FREE',
      credits: 100,
      defaultLat: 10.7981,
      defaultLng: 106.6869,
    },
  });

  // 2. Seed ScarcityTargets (PopMart Blindbox sets)
  await prisma.scarcityTarget.deleteMany({});
  const createdTargets = [];
  for (const item of POPMART_SETS) {
    const t = await prisma.scarcityTarget.create({
      data: {
        ...item,
        userId: vipUser.id,
      },
    });
    createdTargets.push(t);
  }

  // 3. Seed SmartQueue
  await prisma.smartQueue.deleteMany({});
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

  await prisma.smartQueue.create({
    data: {
      userId: freeUser.id,
      targetId: createdTargets[0].id,
      priorityScore: 20,
      creditsStaked: 10,
      position: 2,
      status: 'WAITING',
      autoReserve: false,
    },
  });

  // 4. Seed DropAlertLog
  await prisma.dropAlertLog.deleteMany({});
  await prisma.dropAlertLog.create({
    data: {
      targetId: createdTargets[0].id,
      userId: vipUser.id,
      alertType: 'BOX_AVAILABLE',
      channel: 'PUSH',
      title: '🎁 Labubu Exciting Macaron Vừa Restock!',
      message: 'Phát hiện 3 hộp trống trong Set #40. Hệ thống đã giữ chỗ ưu tiên cho bạn.',
      checkoutUrl: 'https://www.popmart.com/us/pop-now/set/40',
      status: 'SENT',
      payload: { setId: 40, availableBoxes: 3, profile: 'safari_ios_17_0' },
    },
  });

  // 5. Seed PartnerVenues
  await prisma.partnerVenue.deleteMany({});
  for (const venue of PARTNER_VENUES) {
    await prisma.partnerVenue.create({ data: venue });
  }

  // 6. Seed CreditTransactions
  await prisma.creditTransaction.deleteMany({});
  await prisma.creditTransaction.createMany({
    data: [
      {
        userId: vipUser.id,
        amount: 550,
        balanceAfter: 550,
        type: 'TOPUP',
        description: 'Nạp gói VIP Hunter 550 Credits',
      },
      {
        userId: vipUser.id,
        amount: -50,
        balanceAfter: 500,
        type: 'STAKE_QUEUE',
        referenceId: createdTargets[0].id,
        description: 'Đặt cọc ưu tiên SmartQueue cho Labubu Exciting Macaron (Set #40)',
      },
    ],
  });

  console.log(`✅ Seeded ${createdTargets.length} ScarcityTargets, ${PARTNER_VENUES.length} PartnerVenues, Users, SmartQueues, DropAlertLogs, and CreditTransactions!`);
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

