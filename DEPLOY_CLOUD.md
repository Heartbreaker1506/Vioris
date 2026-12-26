# Hướng Dẫn Deploy Cloud (Render / Railway / Supabase + GitHub Pages)

---

## 1. Deploy Backend + PostgreSQL lên Render (1-Click Blueprint)

Repo đã tích hợp sẵn [render.yaml](file:///d:/Vioris/render.yaml), [Dockerfile](file:///d:/Vioris/Vioris_Backend/Dockerfile) và bộ seed JSON ([prisma/seed-data](file:///d:/Vioris/Vioris_Backend/prisma/seed-data)) để tự động tạo đủ **50 SKU Vàng + 4 Concert Quốc tế + 70 Safe Hubs + 20 tin C2C** trên Cloud.

1. Đăng nhập **https://dashboard.render.com** → **New +** → **Blueprint**.
2. Chọn repository **`Heartbreaker1506/Vioris`** (branch `main`).
3. Render tự đọc `render.yaml`, tạo đồng thời:
   - PostgreSQL database `vioris-db`
   - Web Service `vioris-backend` (tự chạy `prisma migrate deploy` + `seedIfEmpty.js` + `npm start` + bật Auto-Monitor Worker ngầm).
4. Trong tab **Environment** của `vioris-backend`, điền key Stripe Test (lấy từ **https://dashboard.stripe.com/test/apikeys**):
   - `STRIPE_SECRET_KEY`: `sk_test_...` (để mở trang quẹt thẻ ảo `4242 4242 4242 4242`, khi thu tiền thật chỉ cần đổi sang `sk_live_...`)
   - `STRIPE_WEBHOOK_SECRET`: `whsec_...` (tạo endpoint trỏ về `https://<ten-app>.onrender.com/api/v1/wallet/global/webhook`, lắng nghe sự kiện `checkout.session.completed`)
5. Kiểm tra API online bằng link:
   - `https://<ten-app>.onrender.com/api/v1/health`

*(Nếu dùng **Railway**: chọn Deploy from GitHub Repo, đặt Root Directory = `Vioris_Backend`, gắn dịch vụ PostgreSQL để lấy `DATABASE_URL`, Railway tự build bằng `Dockerfile`.)*

---

## 2. Nối Frontend PWA (`https://heartbreaker1506.github.io`) với Backend Online

1. Mở GitHub Repo **Settings → Secrets and variables → Actions → Variables**.
2. Tạo Repository Variable mới:
   - Name: `VITE_API_URL`
   - Value: `https://<ten-app>.onrender.com` *(không có dấu `/` ở cuối)*
3. Chạy lại workflow **Deploy Vioris PWA** (`.github/workflows/deploy-pwa.yml`) và gửi URL API online vào nhóm cho Kiệt.

---

## 3. Biến Môi Trường Production, Watchlist V2 & Backup Database Hàng Ngày

- **Khóa bảo mật Production (`render.yaml` / Render Env Vars):**
  - `NODE_ENV=production` *(bắt buộc: tự ẩn stack trace/lỗi SQL 500 và khóa PayOS webhook nếu thiếu chữ ký)*
  - `ALLOW_DEMO_AUTH=false` *(chỉ bật `true` tạm thời khi cần test QA demo)*
  - `CORS_ORIGINS=https://heartbreaker1506.github.io,http://localhost:5173,capacitor://localhost,http://localhost`
- **Nạp Watchlist thực chiến của Phúc (`Watchlist_V2_ThucChien.json`):**
  - Đặt file vào root repo hoặc `Vioris_Backend/prisma/seed-data/Watchlist_V2_ThucChien.json` (hoặc đặt `WATCHLIST_FILE_PATH`), sau đó gọi `POST /api/v1/monitor/watchlist/reload`.
- **Sao lưu Database tự động hàng ngày:**
  - Chạy thủ công / cron trên server: `cd Vioris_Backend && npm run backup:db` → xuất snapshot nén 8 bảng (đã loại `passwordHash`) + `pg_dump` (nếu có) vào `Vioris_Backend/backups/` và tự xoay vòng giữ 14 bản gần nhất.
  - Tự động qua GitHub Actions: [.github/workflows/daily-db-backup.yml](file:///d:/Vioris/.github/workflows/daily-db-backup.yml) chạy `02:00 UTC` hàng ngày (cần thêm Secret `SUPABASE_DIRECT_URL` trong **GitHub Settings → Secrets and variables → Actions**).
  - Trên Supabase Dashboard (`Database → Backups`), bật **Scheduled Daily Backups** để có thêm bản snapshot hạ tầng.

---

## 4. Giữ ấm Server Render (Tránh ngủ đông 15 phút)

- **Workflow tự động trong repo:** [.github/workflows/keep-render-warm.yml](file:///d:/Vioris/.github/workflows/keep-render-warm.yml) ping `GET ${VITE_API_URL}/api/v1/health` mỗi 10 phút (miễn rate-limit, và dùng được luôn biến `VITE_API_URL` hoặc `RENDER_BACKEND_URL`).
- **Khuyên dùng thêm (ổn định hơn GitHub cron):** Tạo monitor miễn phí trên **UptimeRobot** hoặc **cron-job.org** ping `https://<ten-app>.onrender.com/api/v1/ping` mỗi **5 phút** (endpoint `/ping` nhẹ hơn `/health` và không truy vấn DB).
