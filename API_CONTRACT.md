# Vioris Backend — API Contract (v1)

Tài liệu giao tiếp API giữa **Vioris Frontend (`http://localhost:5173`)** và **Vioris Backend (`http://localhost:3000`)**.

- **Base URL (trực tiếp):** `http://localhost:3000/api/v1`
- **Base URL (qua Vite Proxy):** `/api/v1` (xem `Vioris_Frontend/vite.config.ts`)
- **CORS Allowed Origins:** `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:3000`, `capacitor://localhost`, `http://localhost` (`credentials: true`)
- **Allowed Headers:** `Content-Type`, `Authorization`, `x-vioris-user-id`
- **Tiền tệ & Quốc gia hỗ trợ:** `currency`: `USD` (gốc) | `GBP` | `VND` · `countryCode`: `VN` | `US` | `UK`

---

## 1. System & Health Check

### `GET /api/v1/health`
Kiểm tra kết nối PostgreSQL 18 (8 bảng Prisma), Redis/In-Memory Cache và danh sách CORS origins.

**Response `200 OK`:**
```json
{
  "success": true,
  "service": "vioris-backend",
  "status": "OK",
  "corsOrigins": ["http://localhost:5173", "http://127.0.0.1:5173"],
  "database": {
    "provider": "PostgreSQL (Prisma)",
    "connected": true,
    "counts": {
      "User": 4,
      "ScarcityTarget": 54,
      "SmartQueue": 2,
      "DropAlertLog": 1,
      "PartnerVenue": 70,
      "CreditTransaction": 7,
      "TradeListing": 20,
      "MeetupBooking": 0
    }
  },
  "cache": {
    "redisConnected": false,
    "mode": "IN_MEMORY_FALLBACK"
  }
}
```

---

## 2. Quick Demo Auth & Ví Test (100 Credits)

### `POST /api/v1/auth/demo-login`
Đăng nhập nhanh để test toàn bộ luồng đặt slot & cọc 30 Credits. Nếu email mới sẽ tự tạo với **100 Credits**, nếu tài khoản có sẵn `< 100 Credits` hoặc truyền `resetCredits: true` sẽ tự bổ sung đủ tối thiểu **100 Credits**.

**Request Body (tùy chọn các trường):**
```json
{
  "preset": "BUYER_VN"
}
```
*Hoặc tạo/đăng nhập theo email tùy ý:*
```json
{
  "email": "kiet.qa@vioris.io",
  "fullName": "Kiệt Frontend QA",
  "countryCode": "VN",
  "preferredCurrency": "VND",
  "resetCredits": true
}
```
- `preset` hỗ trợ: `BUYER_VN` · `SELLER_VN` · `BUYER_US` · `SELLER_UK`

**Response `200 OK`:**
```json
{
  "success": true,
  "isNewUser": false,
  "grantedCredits": 0,
  "demoToken": "vioris_demo_...",
  "user": {
    "id": "uuid",
    "email": "member@vioris.io",
    "fullName": "Lan Anh (VN Buyer)",
    "tier": "FREE",
    "credits": 150,
    "countryCode": "VN",
    "preferredCurrency": "VND",
    "defaultLat": 10.7992,
    "defaultLng": 106.6852
  },
  "presetsAvailable": ["BUYER_VN", "SELLER_VN", "BUYER_US", "SELLER_UK"]
}
```

### `GET /api/v1/auth/demo-users`
Lấy danh sách toàn bộ tài khoản demo đang hoạt động (`id`, `email`, `credits`, `countryCode`, `preferredCurrency`).

### `POST /api/v1/auth/topup-demo`
Cộng nhanh Credits test vào tài khoản demo.
- **Body:** `{ "userId": "<uuid>", "amount": 100 }`

---

## 3. SmartQueue (Đặt Slot Săn SKU / Vé)

### `GET /api/v1/queues`
- **Query Params:** `?userId=...&targetId=...&status=WAITING`

### `POST /api/v1/queues/join`
Đặt slot xếp hàng cho 1 SKU / Concert Ticket và trừ cọc `creditsStaked` (mặc định `30` Credits).
- **Body:**
```json
{
  "userId": "<uuid>",
  "targetId": "<scarcityTargetUuid>",
  "creditsStaked": 30,
  "autoReserve": true
}
```
- **Response `201 Created`:** Trả về `queue` (kèm `position`, `priorityScore`) và `remainingCredits`.
- **Error `402`:** Không đủ Credits · **Error `409`:** Đã có slot `WAITING` cho target này.

### `POST /api/v1/queues/:id/cancel`
Hủy slot `WAITING` và hoàn lại toàn bộ `creditsStaked` về ví user.

---

## 4. C2C Marketplace (`TradeListing`)

### `GET /api/v1/trades`
Lấy danh sách 20+ tin đăng C2C kèm quy đổi giá đa tiền tệ (`USD`, `GBP`, `VND`).
- **Query Params:**
  - `countryCode`: `VN` | `US` | `UK`
  - `currency`: `USD` | `GBP` | `VND` (tiền tệ hiển thị ở `displayAmount`)
  - `listingType`: `SELL` | `TRADE` | `BOTH`
  - `status`: `ACTIVE` (mặc định) | `RESERVED` | `COMPLETED` | `CANCELLED`
  - `sellerId`, `targetId`

### `POST /api/v1/trades`
Tạo tin đăng bán/đổi đồ mới (tự quy đổi về `basePriceUsd`).
- **Body:**
```json
{
  "sellerId": "<uuid>",
  "targetId": "<optionalTargetUuid>",
  "title": "[Pass] Labubu Macaron Lychee Berry",
  "description": "Check card, seal túi",
  "listingType": "SELL",
  "condition": "OPENED_BOX",
  "price": 520000,
  "currency": "VND",
  "countryCode": "VN",
  "meetupLat": 10.778052,
  "meetupLng": 106.7019
}
```

### `GET /api/v1/trades/:id?currency=VND`
Chi tiết 1 tin đăng C2C (kèm `priceBreakdown: { USD, GBP, VND }`, `seller`, `target`, `meetupBookings`).

---

## 5. Fair-Meet OSRM & Đặt Lịch Hẹn Cọc 30 Credits

### `GET /api/v1/fair-meet/venues`
Danh sách 70 Safe Exchange Hubs & Quán Cafe đối tác (`50 VN` + `13 US` + `7 UK`).
- **Query Params:** `?countryCode=VN|US|UK&city=Ho Chi Minh`

### `POST /api/v1/fair-meet/calculate`
Tính quán cafe trung tâm công bằng nhất qua OSRM Table API & trả **tọa độ Safe Hub công cộng + khoảng cách/thời gian ước lượng** cho 2–6 người.
> **Bảo mật tọa độ (Privacy):** Response tuyệt đối **không** trả về tọa độ riêng (`origin`, `participants` lat/lng, `geographicMidpoint`, `tableApiUrl`, hay `LineString` xuất phát từ nhà riêng).
- **Body:**
```json
{
  "participants": [
    { "id": "u1", "name": "Minh Quân", "latitude": 10.7725, "longitude": 106.6980 },
    { "id": "u2", "name": "Lan Anh", "latitude": 10.7992, "longitude": 106.6852 }
  ]
}
```

### `POST /api/v1/fair-meet/book-meetup`
**Khóa cọc chống bùng 30 Credits mỗi bên** (Buyer `-30`, Seller `-30` trong `prisma.$transaction`) + gọi OSRM tính quán cafe ở giữa. Response chỉ trả về **tọa độ Safe Hub công cộng** (`bestCafe`, `geoJSON` `Point`) và **khoảng cách/thời gian di chuyển ước lượng** (`travelEstimates` / `routes`), không làm lộ tọa độ riêng giữa Buyer và Seller.
- **Body:**
```json
{
  "listingId": "<tradeListingUuid>",
  "buyerId": "<buyerUuid>",
  "buyerLocation": { "lat": 10.7992, "lng": 106.6852 },
  "sellerLocation": { "lat": 10.7725, "lng": 106.6980 },
  "scheduledAt": "2026-12-05T14:00:00.000Z",
  "venueId": "<optionalVenueUuid>",
  "notes": "Hẹn check QR tag tại bàn tầng 1"
}
```
*(Nếu không truyền `listingId`, truyền `sellerId` trực tiếp).*
- **Response `201 Created`:**
  - `privacy`: `{ coordinatesProtected: true, safeHubOnly: true, privateOriginsExposed: false }`
  - `booking`: `{ id, escrowStatus: "LOCKED_BOTH", depositCreditsEach: 30, ... }`
  - `escrow`: `{ depositPerParty: 30, totalLockedCredits: 60, buyerRemainingCredits, sellerRemainingCredits }`
  - `bestCafe`: Thông tin Safe Hub công cộng + `googleMapsUrl` + `fairnessMetrics`
  - `travelEstimates` / `routes`: `[{ participantId, participantName, durationSec, durationMin, distanceMeters, distanceKm, destination }]`
  - `geoJSON`: GeoJSON `FeatureCollection` chỉ chứa điểm `Point` của Safe Hub công cộng.
- **Error `402`:** Buyer hoặc Seller không đủ `30 Credits` (không bên nào bị trừ tiền).

### `GET /api/v1/fair-meet/bookings/:id`
Xem chi tiết lịch hẹn `MeetupBooking`.

### `POST /api/v1/fair-meet/bookings/:id/confirm`
Xác nhận giao dịch thành công → hoàn lại **30 Credits** cho mỗi bên (`COMPLETED_RELEASED`) và chuyển `TradeListing` sang `COMPLETED`.

### `POST /api/v1/fair-meet/bookings/:id/report-noshow`
Báo bùng hẹn (`{ "absentParty": "BUYER" | "SELLER" }`) → hoàn 30 Credits + thưởng thêm 15 Credits cho bên có mặt (`NO_SHOW_FORFEITED`).

---

## 6. Ví PayOS VietQR

### `GET /api/v1/wallet/:userId`
Lấy số dư Credits và 25 giao dịch `CreditTransaction` gần nhất.

### `POST /api/v1/wallet/payos/create`
Tạo link thanh toán & mã VietQR qua `@payos/node`.
- **Body:** `{ "userId": "<uuid>", "amountVnd": 50000, "credits": 50, "description": "VIORIS 50 CR" }`
- **Response `200 OK`:** Trả về `mode` (`PAYOS_LIVE` hoặc `PAYOS_SANDBOX_PREVIEW` khi chưa điền key `.env`) cùng `payment: { bin, checkoutUrl, accountNumber, accountName, amount, orderCode, qrCode }`.

### `GET /api/v1/wallet/payos/:orderId` & `PUT /api/v1/wallet/payos/:orderId`
Tra cứu trạng thái hoặc hủy đơn PayOS.

### `POST /api/v1/wallet/payos/webhook`
Webhook PayOS xác thực chữ ký và tự động cộng Credits vào ví user.

---

## 6B. Ví Stripe / Apple Pay Test (US & UK — `USD` / `GBP`)

Phục vụ nút **Stripe Card / Apple Pay** trên Tab 4 (`WalletVipTab.tsx`) với các gói chuẩn `+100 CR` (`$3.99` / `£3.10`), `+300 CR` (`$10.99` / `£8.50`), `+650 CR` (`$20.99` / `£16.20`).

### `POST /api/v1/wallet/stripe/create`
Tạo phiên thanh toán test Stripe / Apple Pay cho thị trường US (`USD`) hoặc UK (`GBP`).
- **Body:**
```json
{
  "userId": "<uuid>",
  "credits": 300,
  "amountFiat": 10.99,
  "currency": "USD",
  "paymentMethod": "STRIPE_CARD"
}
```
*(Hỗ trợ `currency`: `USD` | `GBP`; `paymentMethod`: `STRIPE_CARD` | `APPLE_PAY`.)*
- **Response `200 OK`:**
```json
{
  "error": 0,
  "message": "Success",
  "mode": "STRIPE_SANDBOX_PREVIEW",
  "creditsToAdd": 300,
  "payment": {
    "sessionId": "cs_test_vioris_...",
    "paymentIntentId": "pi_test_...",
    "clientSecret": "pi_test_..._secret_...",
    "amountFiat": 10.99,
    "amountMinorUnits": 1099,
    "currency": "USD",
    "paymentMethod": "STRIPE_CARD",
    "applePayEnabled": true,
    "status": "requires_confirmation"
  }
}
```

### `POST /api/v1/wallet/stripe/confirm`
Xác nhận thanh toán test thành công và cộng Credits vào ví user (idempotent theo `sessionId`, ghi `CreditTransaction` loại `STRIPE_TOPUP`).
- **Body:**
```json
{
  "sessionId": "cs_test_vioris_...",
  "userId": "<uuid>",
  "credits": 300,
  "amountFiat": 10.99,
  "currency": "USD"
}
```
- **Response `200 OK`:** Trả về `confirmed: true`, `creditsAdded`, `newBalance`, `currency`, `amountFiat`, `transaction`.

---

## 7. Live Radar: PopMart US/UK & Shopify Restock Monitor

### `GET /api/v1/popmart/targets`
Danh sách 50+ SKU đang theo dõi (`?countryCode=US|UK|VN&platform=...&category=...`).

### `GET /api/v1/popmart/scrape` / `POST /api/v1/popmart/scrape`
Cào trực tiếp PopMart qua TLS Safari iPhone 15 (`node-tls-client`).
- **Query/Body:** `?region=US|UK|ALL&setId=40` (`US` → `popmart.com/us` USD, `UK` → `popmart.com/gb` GBP).

### `POST /api/v1/popmart/shopify/scan`
Quét kho PopMart US/UK và các Shopify store (`/products.json` + `sitemap.xml`).
- **Body:**
```json
{
  "regions": ["US", "UK"],
  "setIds": [40, 195],
  "shopifySites": ["https://cncpts.com"],
  "keywords": ["labubu"],
  "currency": "USD"
}
```

### `GET /api/v1/popmart/fingerprint`
Kiểm tra TLS JA4 & Akamai HTTP/2 fingerprint hiện tại.

---

## 8. Concert Tickets (Ticketbox VN & Melon Ticket Quốc Tế)

### `GET /api/v1/concerts`
Lấy toàn bộ danh mục Concert Tickets (7 hạng vé Ticketbox VN + các concert quốc tế Melon Ticket / US / UK).
- **Query Params:** `?countryCode=VN|US|UK&platform=TICKETBOX|MELON_TICKET&currency=USD|GBP|VND`

### `POST /api/v1/concerts/ticketbox/scan`
Quét trạng thái vé Ticketbox VN qua `node-tls-client`.
- **Body (tùy chọn):** `{ "eventUrl": "https://ticketbox.vn/", "targetId": "<optionalUuid>" }`

### `POST /api/v1/concerts/melon/scan`
Quét sự kiện Melon Ticket Global (`tkglobal.melon.com`).
- **Body (tùy chọn):** `{ "prodId": "209561", "eventUrl": "https://tkglobal.melon.com/main/index.htm?langCd=EN" }`

### `POST /api/v1/concerts/scan-all`
Quét đồng bộ cả Ticketbox VN và Melon Ticket Global rồi trả về danh sách concert mới nhất trong DB.

---

## 9. Luồng Test Nhanh Cho Frontend (Kiệt)

1. Gọi `POST /api/v1/auth/demo-login` với `{ "preset": "BUYER_VN" }` → nhận `user.id` và đảm bảo ví có `>= 100 Credits`.
2. Gọi `GET /api/v1/trades?currency=VND` → chọn 1 tin `ACTIVE` (`listing.id`).
3. Gọi `POST /api/v1/fair-meet/book-meetup` với `listingId` + `buyerId` + tọa độ GPS → ví Buyer & Seller mỗi bên trừ **30 Credits**, nhận `bestCafe` + `geoJSON` vẽ lên MapLibre GL.
4. Gọi `POST /api/v1/fair-meet/bookings/:id/confirm` → hoàn lại **30 Credits** mỗi bên.
5. Gọi `GET /api/v1/concerts?currency=USD` và `POST /api/v1/concerts/scan-all` để hiển thị tab Concert Tickets VN & Quốc tế.
