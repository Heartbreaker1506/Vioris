require('dotenv').config();
const app = require('../src/server');
const prisma = require('../src/config/prisma');
const { shutdownPopmartTLS } = require('../src/services/popmartScraper.service');

async function runFairMeetTest() {
  console.log('==============================================================');
  console.log('☕ VIORIS FAIR MEET ENGINE - PRIVACY & OSRM SAFE HUB TEST');
  console.log('==============================================================\n');

  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const samplePayload = {
      participants: [
        {
          id: 'user_1',
          name: 'Minh Quân (Quận 1 - Bến Thành)',
          latitude: 10.7725,
          longitude: 106.6980,
        },
        {
          id: 'user_2',
          name: 'Lan Anh (Phú Nhuận - Phan Xích Long)',
          latitude: 10.7992,
          longitude: 106.6852,
        },
        {
          id: 'user_3',
          name: 'Hoàng Nam (Quận 10 - Sư Vạn Hạnh)',
          latitude: 10.7715,
          longitude: 106.6675,
        },
        {
          id: 'user_4',
          name: 'Thảo Vy (Bình Thạnh - Landmark 81)',
          latitude: 10.7950,
          longitude: 106.7218,
        },
      ],
    };

    console.log(`📡 Gửi POST ${baseUrl}/api/v1/fair-meet/calculate với 4 người...`);
    const response = await fetch(`${baseUrl}/api/v1/fair-meet/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(samplePayload),
    });

    const data = await response.json();

    if (response.status !== 200 || !data.success) {
      throw new Error(`API failed with status ${response.status}: ${JSON.stringify(data)}`);
    }

    // Privacy assertions: ensure private home coordinates are NEVER returned
    const rawJson = JSON.stringify(data);
    if (
      data.geographicMidpoint !== undefined ||
      data.osrmEngine?.tableApiUrl !== undefined ||
      data.participants?.some((p) => p.latitude !== undefined || p.longitude !== undefined) ||
      data.routes?.some((r) => r.origin !== undefined || r.geometry !== undefined) ||
      rawJson.includes('10.7725') ||
      rawJson.includes('106.698') ||
      rawJson.includes('10.7992')
    ) {
      throw new Error('PRIVACY LEAK DETECTED: Private user coordinates appeared in calculate response!');
    }

    console.log(`   ✅ HTTP Status         : ${response.status} OK`);
    console.log(`   🔒 Privacy Protected   : ${data.privacy?.coordinatesProtected} (Safe Hub Only: ${data.privacy?.safeHubOnly})`);
    console.log(`   ✅ OSRM Matrix Provider: ${data.osrmEngine.matrixProvider}`);
    console.log(`   🏆 Safe Hub Công Bằng  : ${data.bestCafe.name} (${data.bestCafe.latitude}, ${data.bestCafe.longitude})`);
    console.log(`   📍 Địa chỉ             : ${data.bestCafe.address}`);
    console.log(`   ⚖️ Fairness Score      : ${data.bestCafe.fairnessMetrics.fairnessScore}/100`);
    console.log(`   ⏱️ Thời gian TB        : ${data.bestCafe.fairnessMetrics.meanDurationMin} phút (Độ lệch chuẩn: ${data.bestCafe.fairnessMetrics.stdDevMin} phút)`);

    console.log('\n🛣️ Ước lượng khoảng cách & thời gian tới Safe Hub (không lộ tọa độ riêng):');
    for (const r of data.routes) {
      console.log(
        `   - ${r.participantName}: ~${r.durationMin} phút (${r.distanceKm} km) -> ${r.destination.name}`
      );
    }

    console.log(`\n🗺️ Public Safe Hub GeoJSON Features: ${data.geoJSON.features.length} feature(s) (${data.geoJSON.features[0].geometry.type})`);
    console.log('🎉 KẾT QUẢ: POST /api/v1/fair-meet/calculate bảo mật tọa độ riêng & tính đúng Safe Hub!');
  } finally {
    server.close();
    await shutdownPopmartTLS();
    await prisma.$disconnect();
  }
}

runFairMeetTest().catch((err) => {
  console.error('❌ Fair Meet Test Failed:', err);
  process.exit(1);
});
