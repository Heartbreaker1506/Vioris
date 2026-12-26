# Vioris Backend — API Contract (v1)

Tài liệu giao tiếp API giữa **Vioris Frontend (`http://localhost:5173`)** và **Vioris Backend (`http://localhost:3000`)**.

- **Base URL (trực tiếp):** `http://localhost:3000/api/v1` (hoặc URL Cloud Render/Railway sau khi deploy)
- **Base URL (qua Vite Proxy):** `/api/v1` (xem `Vioris_Frontend/vite.config.ts`)
- **CORS Allowed Origins:** `https://heartbreaker1506.github.io`, `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:3000`, `capacitor://localhost`, `http://localhost` (`credentials: true`)
- **Authentication Header:** `Authorization: Bearer <accessToken>` (nhận từ `/auth/register`, `/auth/login`, hoặc `/auth/demo-login`)
- **Tiền tệ & Quốc gia hỗ trợ:** `currency`: `USD` (gốc) | `GBP` | `VND` · `countryCode`: `VN` | `US` | `UK`

---

## 1. System & Health Check

### `GET /api/v1/ping`
Endpoint đánh thức server Render siêu nhẹ (không query Database, miễn rate-limit), dùng cho keep-warm ping hoặc retry lúc cold-start.
- **Response `200 OK`:** `{ "ok": true, "success": true, "service": "vioris-backend", "uptimeSec": 120, "timestamp": "..." }`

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

## 2. Real JWT Auth & Internal Demo Test

### `POST /api/v1/auth/register`
Đăng ký tài khoản mới (Email + Password mã hóa `bcrypt`, trả về JWT `accessToken`, ví tách biệt khởi tạo `0 Credits`).
- **Body:** `{ "email": "user@vioris.io", "password": "YourPassword123", "fullName": "Minh Quân", "countryCode": "VN", "preferredCurrency": "VND" }`
- **Response `201 Created`:** `{ "success": true, "accessToken": "eyJ...", "tokenType": "Bearer", "expiresIn": "7d", "user": { ... } }`

### `POST /api/v1/auth/login`
Đăng nhập bằng Email + Password → trả JWT `accessToken`.
- **Body:** `{ "email": "user@vioris.io", "password": "YourPassword123" }`

### `GET /api/v1/auth/me` *(Requires `Authorization: Bearer <token>`)*
Lấy hồ sơ & số dư ví hiện tại của tài khoản đang đăng nhập.

### `POST /api/v1/auth/demo-login` *(Test nội bộ)*
Đăng nhập nhanh phục vụ QA test (cấp tối thiểu `100 Credits` test + trả về cả `accessToken` JWT thật).
- **Body:** `{ "preset": "BUYER_VN" }` (`BUYER_VN` | `SELLER_VN` | `BUYER_US` | `SELLER_UK`) hoặc `{ "email": "..." }`.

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

### `POST /api/v1/queues/captured-cart/pay` *(Requires `Authorization: Bearer <token>`)*
Thanh toán giỏ hàng săn được ở Tab 2 (`Pay Captured Cart -20 CR`): trừ Credits thật trong PostgreSQL, chuyển slot sang `MATCHED`, ghi `CreditTransaction` (`CART_CAPTURE_PAYMENT`), chống trừ trùng idempotent.
- **Body:** `{ "queueId": "<optionalUuid>", "targetId": "<optionalTargetUuid>", "skuCode": "<optionalSku>", "creditCost": 20 }`
- **Response `200 OK`:** `{ "success": true, "alreadyPaid": false, "deductedCredits": 20, "newBalance": 80, "queue": { ... }, "transaction": { ... } }`
- **Error `402`:** Không đủ Credits (`Insufficient credits`).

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
> **Bảo mật tọa độ & Khu vực (Privacy + Geo-Guard):**
> - Response tuyệt đối **không** trả về tọa độ riêng (`origin`, `participants` lat/lng, `geographicMidpoint`, `tableApiUrl`, hay `LineString` xuất phát từ nhà riêng).
> - Backend tự kiểm tra khoảng cách tối đa giữa các người tham gia (`<= 100 km`) và khớp quốc gia/bán kính quán (`<= 60 km`). Nếu khác thành phố/quốc gia (vd TP.HCM ↔ Hà Nội hoặc TP.HCM ↔ London), API trả HTTP **`422`** (`code: "FAIRMEET_OUT_OF_REGION"`), không chọn bừa quán khác tỉnh/quốc gia.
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

### `POST /api/v1/wallet/payos/confirm` *(Requires `Authorization: Bearer <token>`)*
Xác nhận đơn PayOS VietQR (`Confirm VietQR Paid`):
- Nếu đã điền `PAYOS_CLIENT_ID` / `PAYOS_API_KEY` / `PAYOS_CHECKSUM_KEY`: gọi `payOS.getPaymentLinkInfomation(orderCode)` kiểm tra trạng thái thực (`PAID` mới cộng Credits, chống cộng trùng theo `payosOrderCode`).
- Khi chạy Sandbox Test (`PAYOS_SANDBOX_PREVIEW` hoặc bật `ALLOW_PAYOS_SANDBOX_CONFIRM=true`): cho phép chủ đơn xác nhận đơn test `orderCode` để cộng Credits test vào PostgreSQL (chặn `403` nếu xác nhận đơn người khác).
- **Body:** `{ "orderCode": "12345678" }`

### `POST /api/v1/wallet/payos/webhook`
Webhook PayOS xác thực chữ ký và tự động cộng Credits vào ví user.

---

## 6B. Thanh toán Quốc tế THẬT (`Stripe Checkout` USD/GBP + Webhook)

### `POST /api/v1/wallet/global/create-checkout` *(Requires `Authorization: Bearer <token>`)*
Tạo Stripe Checkout Session thật (hỗ trợ Visa/Mastercard `4242...`, Apple Pay, Google Pay) theo gói chuẩn Backend (`100 CR`: `$3.99` / `£3.10`, `300 CR`: `$10.99` / `£8.50`, `650 CR`: `$20.99` / `£16.20`).
- **Body:**
```json
{
  "credits": 300,
  "currency": "USD",
  "successUrl": "https://heartbreaker1506.github.io/Vioris/?tab=wallet&stripe=success",
  "cancelUrl": "https://heartbreaker1506.github.io/Vioris/?tab=wallet&stripe=cancel"
}
```
- **Response `200 OK`:**
```json
{
  "error": 0,
  "success": true,
  "mode": "STRIPE_TEST_MODE",
  "creditsToAdd": 300,
  "payment": {
    "sessionId": "cs_test_...",
    "checkoutUrl": "https://checkout.stripe.com/c/pay/cs_test_...",
    "amountFiat": 10.99,
    "amountMinorUnits": 1099,
    "currency": "USD",
    "paymentMethods": ["card", "apple_pay", "google_pay"],
    "status": "open"
  }
}
```

### `POST /api/v1/wallet/global/webhook`
Public Stripe Webhook nhận raw JSON body + header `stripe-signature`, xác thực chữ ký bằng `STRIPE_WEBHOOK_SECRET`, tự động cộng Credits vào PostgreSQL khi `checkout.session.completed` (`payment_status === 'paid'`) và chống cộng trùng idempotent theo `session.id`.

### `GET /api/v1/wallet/me` *(Requires `Authorization: Bearer <token>`)*
Lấy số dư Credits và lịch sử giao dịch của user hiện tại.

---

## 6C. Auto-Monitor Background Worker & Real-Time SSE (`/api/v1/monitor`)

### `GET /api/v1/monitor/status`
Xem trạng thái worker cào ngầm (`enabled`, `sseSupported`, `connectedStreamClients`, `isRunning`, `intervalSec`, `cycleCount`, `uptimeSec`, `memoryRssMb`, `watchlist`, `tlsRotation`, `lastSummary`).

### `GET /api/v1/monitor/stream?token=<accessToken>` *(Requires JWT `?token=` or `Authorization: Bearer`)*
Kết nối **Server-Sent Events (SSE)** đẩy cảnh báo thời gian thực (`event: connected`, heartbeat `: keepalive`, và `event: restock`).
- **Event `restock` payload:** `{ "skuCode": "PM-675-MAC-SEC", "name": "...", "stockStatus": "IN_STOCK", "checkoutUrl": "https://...", "platform": "POPMART_US", "detectedAt": "..." }`

### `GET /api/v1/monitor/watchlist` & `POST /api/v1/monitor/watchlist/reload` *(Requires JWT)*
Xem Watchlist V2 hiện hành + bộ lọc hàng giả (`antiFakeRules`), hoặc hot-reload file `Watchlist_V2_ThucChien.json` vào Worker mà không cần restart server.

### `POST /api/v1/monitor/trigger` *(Requires JWT)*
Kích hoạt ngay 1 chu kỳ quét Watchlist (`PopMart US/UK`, `Shopify`, `Ticketbox VN`, `Melon Ticket`, `Ticketmaster US/UK`, `AXS`, và đồng bộ giá Resale + `roiPercent`).

### `POST /api/v1/monitor/test-alert` *(Requires JWT)*
Bắn ngay 1 sự kiện SSE `restock` để QA test chuông báo động 2h sáng trên Frontend/APK.

---

## 7. Live Radar: PopMart US/UK, TLS Rotation & Black-Market Resale ROI%

### `GET /api/v1/popmart/targets`
Danh sách 50+ SKU đang theo dõi (`?countryCode=US|UK|VN&platform=...&category=...`), kèm sẵn `roiPercent` & `profitVnd`.

### `GET /api/v1/popmart/scrape` / `POST /api/v1/popmart/scrape` *(Requires JWT)*
Cào trực tiếp PopMart qua TLS Safari iPhone 15 + lớp xoay TLS dự phòng Chrome/Safari/Firefox/`curl-impersonate` khi gặp `403`.
- **Query/Body:** `?region=US|UK|ALL&setId=40` (`US` → `popmart.com/us` USD, `UK` → `popmart.com/gb` GBP).

### `POST /api/v1/popmart/shopify/scan` *(Requires JWT)*
Quét kho PopMart US/UK và các Shopify store (`/products.json` + `sitemap.xml`), tự động lọc hàng giả qua Watchlist V2 Anti-Fake Filter.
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

### `GET /api/v1/popmart/resale-stats` & `POST /api/v1/popmart/resale/scan` *(Scan requires JWT)*
Quét giá bán lại thực tế từ Shopee VN & TikTok Shop (`?__loader=` JSON), lọc từ khóa `rep / fake / 1:1 / vỏ hộp / quá rẻ`, tính trung vị `resaleRefVnd` và `roiPercent` lưu vào `ScarcityTarget`.

### `GET /api/v1/popmart/fingerprint`
Kiểm tra TLS JA4, Akamai HTTP/2 fingerprint và thống kê xoay TLS (`tlsRotation`).

---

## 8. Concert Tickets (Ticketbox VN, Melon Global, Ticketmaster US/UK & AXS)

### `GET /api/v1/concerts`
Lấy toàn bộ danh mục Concert Tickets (**Ticketbox VN**, **Melon Ticket Global**, **Ticketmaster US/UK**, **AXS UK/US**), kèm `roiPercent` & `priceBreakdown`.
- **Query Params:** `?countryCode=VN|US|UK&platform=TICKETBOX|MELON_TICKET|TICKETMASTER|AXS&currency=USD|GBP|VND`

### `POST /api/v1/concerts/ticketbox/scan` *(Requires JWT)*
Quét storefront Ticketbox VN hoặc JSON `event-info` (`{ "eventId": "...", "bookingId": "..." }` hoặc `{ "eventUrl": "https://ticketbox.vn/" }`).

### `POST /api/v1/concerts/melon/scan` *(Requires JWT)*
Quét Melon Ticket Global HTML hoặc API ghế `seatStateInfo.json` (`{ "prodId": "209561", "scheduleNo": "...", "seatId": "..." }`).

### `POST /api/v1/concerts/ticketmaster/scan` & `POST /api/v1/concerts/axs/scan` *(Requires JWT)*
Quét vé US/UK trên Ticketmaster (`TICKETMASTER_API_KEY` nếu có hoặc TLS storefront) và AXS (`{ "countryCode": "US" | "UK" }`).

### `POST /api/v1/concerts/scan-all` *(Requires JWT)*
Quét đồng bộ cả 4 nguồn (**Ticketbox VN**, **Melon Global**, **Ticketmaster**, **AXS**) rồi trả về danh sách concert mới nhất trong DB.

---

## 8B. Bảo Mật Production & Rate Limit

- `express-rate-limit` áp dụng cho `/api/v1` (riêng `/auth/login`, `/auth/register`, `/auth/demo-login` giới hạn 40 req/15p; các route `/scrape`, `/scan`, `/trigger` giới hạn 30 req/p). Webhooks Stripe/PayOS, `/health` và SSE `/monitor/stream` được miễn giới hạn global.
- Khi `NODE_ENV=production`: ẩn hoàn toàn stack trace và lỗi DB nội bộ ở HTTP 500, tắt `/auth/demo-login` & `/auth/topup-demo` (trừ khi `ALLOW_DEMO_AUTH=true`), và khóa webhook PayOS nếu chưa cấu hình key thật.

---

## 9. Luồng Test Nhanh Cho Frontend (Kiệt)

1. Gọi `POST /api/v1/auth/demo-login` với `{ "preset": "BUYER_VN" }` → nhận `user.id` và đảm bảo ví có `>= 100 Credits`.
2. Gọi `GET /api/v1/trades?currency=VND` → chọn 1 tin `ACTIVE` (`listing.id`).
3. Gọi `POST /api/v1/fair-meet/book-meetup` với `listingId` + `buyerId` + tọa độ GPS → ví Buyer & Seller mỗi bên trừ **30 Credits**, nhận `bestCafe` + `geoJSON` vẽ lên MapLibre GL.
4. Gọi `POST /api/v1/fair-meet/bookings/:id/confirm` → hoàn lại **30 Credits** mỗi bên.
5. Gọi `GET /api/v1/concerts?currency=USD` và `POST /api/v1/concerts/scan-all` để hiển thị tab Concert Tickets VN & Quốc tế.
