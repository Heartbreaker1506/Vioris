# Vioris Backend

Backend core cho hệ thống **Vioris** (Node.js/Express + Prisma + PostgreSQL + Redis), tích hợp 2 Engine cốt lõi:
1. **PopMart TLS Scraper (`popmartScraper.service.js`)**: Giả lập TLS JA3/JA4 & Akamai HTTP/2 Fingerprint của **Safari iPhone 15 (`safari_ios_17_0`, `safari_ios_18_0`, `safari_ios_18_5`)** bằng `node-tls-client` kết hợp logic blindbox của `popmart-bot-api` để vượt qua Akamai/Cloudflare (`200 OK`, chống dính `403 Forbidden`).
2. **Fair Meet OSRM Engine (`fairMeet.service.js`)**: Tính toán điểm hẹn công bằng nhất cho nhóm **2 - 6 người** thông qua **OSRM Table API** (ma trận thời gian di chuyển thực tế) và **OSRM Route API** (trả về Quán Cafe đối tác công bằng nhất + mảng tọa độ đường đi chuẩn **GeoJSON**).

---

## 1. Cấu trúc Database (`prisma/schema.prisma`)

Gồm 6 bảng chuẩn đã được migrate và seed dữ liệu mẫu:
- `User` (`users`): Thông tin người dùng, hạng thành viên (`FREE`, `VIP`), số dư `credits`, tọa độ mặc định.
- `ScarcityTarget` (`scarcity_targets`): Danh sách sản phẩm giới hạn / Blindbox PopMart đang theo dõi (`spuExtId`, `targetUrl`, `stockStatus`, `availableBoxes`).
- `SmartQueue` (`smart_queues`): Hàng đợi thông minh ưu tiên theo `priorityScore` & `creditsStaked` để giữ chỗ tự động khi restock.
- `DropAlertLog` (`drop_alert_logs`): Lịch sử cảnh báo khi phát hiện restock / hộp trống.
- `PartnerVenue` (`partner_venues`): Danh sách quán Cafe đối tác (tọa độ `latitude`, `longitude`, `rating`, `amenities`, `commissionRate`) phục vụ tính năng Fair Meet.
- `CreditTransaction` (`credit_transactions`): Sổ cái giao dịch nạp / đặt cọc / hoàn trả credit.

---

## 2. Các lệnh khởi chạy & kiểm thử nhanh

```bash
# 1. Chạy Prisma Migration & Seed dữ liệu mẫu
npm run prisma:migrate
npm run prisma:seed

# 2. Chạy thử Script Cào PopMart (Giả lập Safari iPhone 15 -> 200 OK)
npm run test:popmart

# 3. Chạy thử API Tính Điểm Hẹn Công Bằng (OSRM Table + GeoJSON Routes)
npm run test:fairmeet

# 4. Khởi động Server (Port 3000)
npm start
```

---

## 3. Danh sách API Endpoints

### `GET /api/v1/health`
Kiểm tra trạng thái kết nối PostgreSQL (kèm số lượng bản ghi 6 bảng) và Redis Cache.

### `GET /api/v1/popmart/scrape?setId=40` (hoặc `POST /api/v1/popmart/scrape`)
Cào dữ liệu sản phẩm PopMart bằng TLS Fingerprint của **Safari iPhone 15**, trả về `200 OK` cùng thông tin sản phẩm, trạng thái set hộp và cấu hình TLS.

### `POST /api/v1/fair-meet/calculate`
Nhận mảng tọa độ từ **2 - 6 người**, gọi **OSRM Table API** tính ma trận thời gian di chuyển và trả về quán Cafe công bằng nhất kèm tọa độ đường đi **GeoJSON (`LineString` & `FeatureCollection`)**.

