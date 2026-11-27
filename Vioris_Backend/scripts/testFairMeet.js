require('dotenv').config();
const app = require('../src/server');
const prisma = require('../src/config/prisma');
const { shutdownPopmartTLS } = require('../src/services/popmartScraper.service');

async function runFairMeetTest() {
  console.log('==============================================================');
  console.log('☕ VIORIS FAIR MEET ENGINE - OSRM TABLE & GEOJSON ROUTE TEST');
  console.log('==============================================================\n');

  const server = app.listen(0); // Ephemeral port for self-contained HTTP test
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

    console.log(`   ✅ HTTP Status         : ${response.status} OK`);
    console.log(`   ✅ OSRM Matrix Provider: ${data.osrmEngine.matrixProvider}`);
    console.log(`   ✅ Geographic Midpoint : (${data.geographicMidpoint.latitude}, ${data.geographicMidpoint.longitude})`);
    console.log(`   🏆 Quán Cafe Công Bằng : ${data.bestCafe.name}`);
    console.log(`   📍 Địa chỉ             : ${data.bestCafe.address}`);
    console.log(`   ⚖️ Fairness Score      : ${data.bestCafe.fairnessMetrics.fairnessScore}/100`);
    console.log(`   ⏱️ Thời gian TB        : ${data.bestCafe.fairnessMetrics.meanDurationMin} phút (Độ lệch chuẩn: ${data.bestCafe.fairnessMetrics.stdDevMin} phút)`);

    console.log('\n🛣️ Chi tiết lộ trình & GeoJSON của từng người:');
    for (const r of data.routes) {
      console.log(
        `   - ${r.participantName}: ${r.durationMin} phút (${r.distanceKm} km) | GeoJSON ${r.geometry.type} (${r.geometry.coordinates.length} tọa độ đường đi)`
      );
    }

    console.log(`\n🗺️ Tổng số GeoJSON Features trả về: ${data.geoJSON.features.length} features`);
    console.log('🎉 KẾT QUẢ: API POST /api/v1/fair-meet/calculate hoạt động hoàn hảo!');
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

