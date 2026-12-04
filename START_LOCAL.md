# Hướng Dẫn Chạy Vioris Local (1-Click Setup)

Hướng dẫn dựng nhanh toàn bộ stack **PostgreSQL + Redis + Backend (`:3000`) + Frontend (`:5173`)** để cả team chạy test chung.

---

## 1. Bật Database (PostgreSQL & Redis)

**Cách A — Dùng Docker (khuyên dùng nếu máy chưa cài PostgreSQL 18):**
```powershell
cd Vioris_Backend
docker compose up -d
```
*(Tự động bật PostgreSQL 16 cổng `5432`, DB `vioris_db`, user `postgres`/`123456` và Redis cổng `6379`.)*

**Cách B — Dùng PostgreSQL 18 cài sẵn trên Windows:**
- Đảm bảo service `postgresql-x64-18` đang chạy và đã có database `vioris_db` (mật khẩu `123456`).
- Redis không bắt buộc (nếu chưa bật cổng `6379`, Backend tự chuyển sang chế độ In-Memory TTL Cache).

---

## 2. Cài đặt & Seed dữ liệu Backend (50 SKU + 70 Safe Hubs + 20 C2C)

> **Lưu ý dữ liệu Excel:** Nếu thư mục gốc `Vioris/` chưa có 4 file `.xlsx` (do được `.gitignore`), hãy chép vào thư mục gốc `Vioris/` trước khi chạy lệnh `prisma:seed`:
> - `50 SKU Vàng (Art Toys & Concert) - Vioris.xlsx`
> - `50 Quán Cafe Đối Tác Sơ Tuyển - Vioris Fair-Meet (TP.HCM & Hà Nội).xlsx`
> - `20 Safe Exchange Hubs US-UK.xlsx`
> - `20_Tin_Dang_C2C_Mau_Vioris.xlsx`

```powershell
cd Vioris_Backend
copy .env.example .env
npm install
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm start
```

Kiểm tra nhanh Backend đã sẵn sàng (mở trình duyệt hoặc `curl`):
- **Health Check:** `http://localhost:3000/api/v1/health`
- Kết quả chuẩn phải thấy: `PartnerVenue: 70`, `TradeListing: 20`, `ScarcityTarget: 54`, `User: 4`.

---

## 3. Chạy Frontend (`http://localhost:5173`)

Mở một terminal mới tại thư mục gốc `Vioris/`:
```powershell
cd Vioris_Frontend
npm install
npm run dev
```
Truy cập **http://localhost:5173** (Vite tự proxy `/api/*` sang `http://localhost:3000`, đồng thời Backend đã bật CORS cho `http://localhost:5173`).

---

## 4. Các lệnh test nhanh (trong `Vioris_Backend`)

```powershell
npm run test:auth-concert   # CORS + Demo Auth 100 CR + SmartQueue + Book Meetup + Ticketbox/Melon
npm run test:fairmeet       # Thuật toán Fair-Meet OSRM + kiểm tra bảo mật tọa độ riêng
npm run test:book-meetup    # Cọc 30 CR mỗi bên + hoàn cọc + PayOS + Stripe USD/GBP
npm run test:popmart        # Giả lập TLS Safari iPhone 15 vượt Akamai PopMart US & UK (200 OK)
npm run test:shopify        # Bộ cào PopMart US/UK & Shopify Restock Monitor
```
