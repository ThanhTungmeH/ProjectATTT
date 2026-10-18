# 🛡️ DỰ ÁN NGHIÊN CỨU BẢO MẬT ĐỒNG BỘ DỮ LIỆU TÀI CHÍNH
## PHÒNG CHỐNG TẤN CÔNG MAN-IN-THE-MIDDLE (MITM) & REPLAY ATTACK

> **Môn học:** An toàn Thông tin / An ninh Mạng  
> **Kịch bản thực tế:** Bảo vệ luồng dữ liệu lãi suất liên ngân hàng từ Ngân hàng Nhà nước (SBV) về cơ sở dữ liệu nội bộ của công ty Fintech.  
> **Mô hình triển khai:** Red Team (Tấn công thực nghiệm) vs Blue Team (Phòng thủ chiều sâu).

---

## 👥 1. BẢNG PHÂN CÔNG CÔNG VIỆC NHÓM (4 THÀNH VIÊN)

| Vai trò | Phụ trách chính | Thư mục làm việc | Nhiệm vụ cốt lõi |
| :--- | :--- | :--- | :--- |
| **TV 1: Data & Crypto** | Thu thập dữ liệu & Mã hóa | [`fetcher/`](./fetcher/) | Quản lý script Python lấy lãi suất SBV, đóng gói JSON chuẩn hóa (Canonical JSON), tính mã băm HMAC-SHA256, sinh UUIDv4 Nonce và Unix Timestamp. |
| **TV 2: Pen-tester (Hacker)** | Red Team: Khai thác lỗ hổng | [`pentest/`](./pentest/) | Cấu hình mạng / Kali Linux / mitmproxy, viết script tự động sửa đổi dữ liệu (Data Tampering) và script phát lại gói tin cũ (Replay Attack). |
| **TV 3: Backend & Security** | Blue Team: Cổng an ninh & Lưu trữ | [`backend/`](./backend/) | Xây dựng API NestJS, Security Guard (so sánh HMAC timing-safe, lọc Timestamp 30s, check Nonce Redis), lưu trữ PostgreSQL, bảo mật Admin JWT HttpOnly + Blacklist. |
| **TV 4: Frontend & Report** | SOC Dashboard & Báo cáo | [`frontend/`](./frontend/), [`docs/`](./docs/) | Xây dựng Next.js Dashboard vẽ biểu đồ lãi suất VNIBOR tương tác, hiển thị luồng cảnh báo đỏ thời gian thực (WebSocket), viết báo cáo và vẽ sơ đồ kỹ thuật. |

---

## 📊 2. BÁO CÁO HIỆN TRẠNG DỰ ÁN: CÁC TÍNH NĂNG ĐÃ LÀM ĐƯỢC GÌ?

Dự án hiện tại **ĐÃ LÀ MỘT HỆ THỐNG HOÀN CHỈNH CHẠY ĐƯỢC END-TO-END 100%**. Dưới đây là bảng phân loại chi tiết các chức năng:

### ✅ A. Các chức năng ĐÃ HOÀN THIỆN Ở MỨC THỰC CHIẾN (Production / Security-Grade)

| Chức năng | Cơ chế kỹ thuật | Trạng thái |
| :--- | :--- | :---: |
| **Chống Data Tampering** | Sử dụng thuật toán **HMAC-SHA256** với chuỗi chuẩn hóa `Canonical JSON` (sắp xếp key alphabet, loại bỏ khoảng trắng dư). Kiểm tra chữ ký bằng `crypto.timingSafeEqual` để triệt tiêu lỗ hổng Timing Attack. | **100%** |
| **Chống Replay bằng Timestamp** | Kiểm tra độ lệch thời gian của Unix Timestamp: $\|t_{\text{server}} - t_{\text{client}}\| \le 30 \text{ giây}$. Quá 30 giây lập tức từ chối với mã lỗi `403 Forbidden`. | **100%** |
| **Chống Replay bằng Nonce (Redis)** | Mỗi request mang 1 mã UUIDv4 duy nhất. Server lưu vào Redis với lệnh nguyên tử `SET nonce:<uuid> 1 EX 30 NX`. Nếu Nonce đã tồn tại $\rightarrow$ Chặn đứng đòn Replay trong cửa sổ 30 giây. | **100%** |
| **Bảo mật Quản trị viên (Admin Session)** | Cấp JWT lưu trong **HttpOnly, SameSite=Lax, Secure Cookie**. JavaScript độc hại phía client không thể đọc được (Chống đánh cắp token qua lỗ hổng XSS). | **100%** |
| **Cơ chế Logout an toàn (Token Blacklist)** | Khi Admin đăng xuất, JTI (JWT ID) được đưa vào **Redis Blacklist** với thời gian sống đúng bằng hạn còn lại của token. Dù hacker có sao chép cookie cũng không thể dùng lại. | **100%** |
| **Cơ sở dữ liệu Bền vững (PostgreSQL)** | Tự động khởi tạo và lưu lịch sử lãi suất (`sync_records`, `rate_items`) và toàn bộ nhật ký các cuộc tấn công (`security_alerts`) vào PostgreSQL 16. | **100%** |
| **Cảnh báo Tấn công Thời gian thực** | Tích hợp **WebSocket Server (Socket.io)** tại Backend. Bất kỳ khi nào phát hiện Tampering hay Replay Attack, tín hiệu lập tức được bắn thẳng lên SOC Dashboard mà không cần F5 trình duyệt. | **100%** |
| **Công cụ Tấn công Red Team** | Script `pentest/mitm_tamper.py` hoạt động trực tiếp với `mitmproxy`/`mitmdump`. Script `pentest/replay_attack.py` hỗ trợ bắn phá lặp lại gói tin có hoặc không có headers. | **100%** |

---

### ⚠️ B. Các chức năng ĐANG Ở MỨC ĐỘ DEMO / GIẢ LẬP (Cần hiểu rõ khi thuyết trình)

| Điểm lưu ý | Hiện trạng trong mã nguồn | Lý do thiết kế & Ý nghĩa khi bảo vệ đồ án |
| :--- | :--- | :--- |
| **Nguồn dữ liệu lãi suất (`crawler.py`)** | Đang sử dụng bộ **mô phỏng thị trường thực tế** dựa trên bảng lãi suất tham chiếu của Ngân hàng Nhà nước (SBV) kèm độ rung lắc ngẫu nhiên ($\pm 0.04\%$) mỗi 10 giây. | **Chủ đích an toàn khi thuyết trình:** Tránh nguy cơ bị web SBV (`sbv.gov.vn`) chặn IP (CAPTCHA/WAF 403) hoặc nghẽn mạng làm hỏng buổi demo trực tiếp trước hội đồng. |
| **Cơ chế Fallback thông minh (Postgres & Redis)** | Nếu máy thành viên **chưa bật Docker**, cả `RedisService` và `DatabaseService` đều tự động kích hoạt chế độ **In-Memory Resilient Fallback**. | Giúp thành viên trong nhóm có thể mở code test logic ngay lập tức mà không bao giờ bị crash server do thiếu dịch vụ ngoài. |
| **Tài khoản Admin mặc định** | Cấu hình sẵn trong `.env`: tài khoản `admin` / mật khẩu `admin@fintech2026`. | Thuận tiện cho việc đăng nhập biểu diễn nhanh trong buổi báo cáo. |
| **Nút gạt bảo mật trên giao diện** | Nút *"Chuyển đổi Phase 1 $\leftrightarrow$ Phase 3"* trên Dashboard gọi API `/api/rates/toggle-security`. | Giúp người thuyết trình chuyển đổi nhanh giữa hệ thống có lỗi và hệ thống đã vá mà **không cần phải khởi động lại server**. |

---

## 🎬 3. HƯỚNG DẪN CHẠY DEMO TỪNG BƯỚC (DÀNH CHO BUỔI BÁO CÁO)

### Bước 0: Chuẩn bị Môi trường (Chạy 1 lần đầu)
1. **Khởi động Docker (PostgreSQL 16 & Redis 7)**:
   ```powershell
   docker compose up -d
   ```
   *(Kiểm tra: `docker ps` sẽ thấy 2 container `attt-postgres` và `attt-redis` đang chạy Healthy).*

2. **Cài đặt thư viện Python (Thư mục gốc)**:
   ```powershell
   cd d:\ATTT\fetcher
   pip install -r requirements.txt

   cd d:\ATTT\pentest
   pip install -r requirements.txt
   ```

---

### Bước 1: Khởi động Hệ thống
Mở **3 cửa sổ PowerShell** riêng biệt:

- **Terminal 1: Chạy Backend NestJS (Cổng 3001)**
  ```powershell
  cd d:\ATTT\backend
  npm run start:dev
  ```

- **Terminal 2: Chạy Frontend SOC Dashboard (Cổng 3000)**
  ```powershell
  cd d:\ATTT\frontend
  npm run dev
  ```
  👉 Mở trình duyệt tại: **`http://localhost:3000`**

- **Terminal 3: Chạy Data Fetcher Agent (Python)**
  ```powershell
  cd d:\ATTT\fetcher
  python client.py --vulnerable
  ```
  *Lúc này trên Dashboard, bạn sẽ thấy cột biểu đồ lãi suất xanh lam (VNIBOR) bắt đầu nhảy số liệu theo chu kỳ 10 giây.*

---

### 💣 Bước 2: DEMO GIAI ĐOẠN 1 - TẤN CÔNG THÀNH CÔNG (RED TEAM)

**Mục tiêu:** Chứng minh hệ thống truyền thống gửi plaintext rất dễ bị tấn công.

#### Kịch bản 1: Man-in-the-Middle (Thao túng dữ liệu lãi suất)
1. Đảm bảo Dashboard đang ở chế độ **`Phase 1: Vulnerable`** (đèn đỏ/vàng trên header).
2. Chạy công cụ can thiệp gói tin của Hacker ở Terminal thứ 4:
   ```powershell
   cd d:\ATTT\pentest
   mitmdump -s mitm_tamper.py -p 8080
   ```
3. Định tuyến proxy cho Python Fetcher để đi qua trạm kiểm soát của Hacker:
   ```powershell
   $env:HTTP_PROXY="http://127.0.0.1:8080"
   python client.py --vulnerable
   ```
4. **Kết quả quan sát trên Dashboard:**
   - Cột lãi suất Qua đêm (ON) nhảy vọt từ ~4.8% lên **18.50%**!
   - Đèn trạng thái chuyển sang **đỏ rực**: `CẢNH BÁO: DỮ LIỆU BỊ SỬA ĐỔI (TAMPERED)`.
   - Cơ sở dữ liệu ghi nhận số liệu giả mạo $\rightarrow$ *Tấn công MITM thành công!*

#### Kịch bản 2: Replay Attack (Phát lại gói tin cũ)
1. Ở cửa sổ Terminal của Pentest:
   ```powershell
   python replay_attack.py --url http://localhost:3001/api/rates/sync --count 3
   ```
2. **Kết quả:** Backend chấp nhận toàn bộ (`HTTP 200/201 OK`), ép hệ thống ghi đè dữ liệu cũ.

---

### 🛡️ Bước 3: DEMO GIAI ĐOẠN 3 - LÁ CHẮN AN NINH HOẠT ĐỘNG (BLUE TEAM)

**Mục tiêu:** Kích hoạt cơ chế phòng thủ chuyên sâu và chứng minh Hacker bị đánh bại hoàn toàn.

1. **Bật chế độ bảo vệ**:
   - Bấm nút **"Kích hoạt Phase 3 (Bật Lá Chắn HMAC)"** trên thanh Header của Dashboard.
   - Hoặc chuyển chế độ của Python Fetcher sang bảo mật:
     ```powershell
     python client.py --protected
     ```
2. **Thử nghiệm lại Tấn công MITM:**
   - Hacker cố tình sửa đổi payload qua mitmproxy.
   - **Kết quả:** Backend tính lại mã băm HMAC $\rightarrow$ Phát hiện chữ ký không khớp $\rightarrow$ Trả về **`HTTP 401 Unauthorized (HMAC_SIGNATURE_MISMATCH)`**.
   - Bảng **RED TEAM ATTACK RADAR** trên Dashboard ngay lập tức nháy chuông và hiện thông báo đỏ:
     `TẤN CÔNG THAO TÚNG DỮ LIỆU (DATA TAMPERING / MITM) BỊ CHẶN ĐỨNG!`.

3. **Thử nghiệm lại Tấn công Replay Attack:**
   - Chạy script bắn lại gói tin cũ kèm headers:
     ```powershell
     python replay_attack.py --url http://localhost:3001/api/rates/sync --count 3 --with-headers
     ```
   - **Kết quả:**
     - Lần 1: Bị từ chối ngay do Timestamp đã quá hạn 30 giây (`HTTP 403 Forbidden`).
     - Nếu chỉnh giờ gian lận: Bị Redis chặn đứng do Nonce đã xuất hiện trước đó (`REPLAY_ATTACK_DETECTED`).
     - Radar trên Dashboard tiếp tục hiện cảnh báo ngăn chặn Replay Attack!

---

### 🔑 Bước 4: DEMO BẢO MẬT QUẢN TRỊ VIÊN (ADMIN SESSION)

1. Trên Dashboard, bấm nút **"Admin Login"**.
2. Nhập thông tin: `admin` / `admin@fintech2026`.
3. Kiểm tra bằng Developer Tools (F12 $\rightarrow$ Application $\rightarrow$ Cookies):
   - Thấy cookie `admin_jwt` có cờ **HttpOnly** $\rightarrow$ Chứng minh mã độc JavaScript/XSS không thể đọc trộm token.
4. Bấm nút **Đăng xuất (Logout)**:
   - Backend đưa Token JTI vào **Redis Blacklist**.
   - Thử sao chép token cũ gọi API `/api/auth/me` $\rightarrow$ Server trả về `401 Unauthorized` vì token đã bị vô hiệu hóa trong Redis.

---

## 📁 4. CẤU TRÚC MÃ NGUỒN TOÀN BỘ DỰ ÁN

```
d:/ATTT/
├── 📄 docker-compose.yml          # Container PostgreSQL 16 & Redis 7
├── 📄 README.md                   # Toàn bộ cẩm nang dự án (File này)
├── 📄 .gitignore                  # Cấu hình bỏ qua tệp rác
│
├── 📁 fetcher/                    # [TV 1] Python Fetcher & Cryptography
│   ├── crawler.py                 # Thu thập/mô phỏng lãi suất liên ngân hàng
│   ├── client.py                  # Gửi request (Hỗ trợ --vulnerable và --protected)
│   ├── requirements.txt
│   ├── .env & .env.example
│   └── README.md
│
├── 📁 pentest/                    # [TV 2] Công cụ Hacker Red Team
│   ├── mitm_tamper.py             # Script mitmproxy tự động đổi rate thành 18.5%
│   ├── replay_attack.py           # Script tự động bắn phá gói tin cũ
│   ├── requirements.txt
│   └── README.md
│
├── 📁 backend/                    # [TV 3] NestJS Backend & Bảo mật Chiều sâu
│   ├── src/
│   │   ├── database/              # PostgreSQL Service (Schema SQL & Connection Pool)
│   │   ├── redis/                 # Redis Service (Nonce TTL & Token Blacklist)
│   │   ├── security/              # HMAC-SHA256, Canonical JSON, SecurityGuard
│   │   ├── gateway/               # WebSocket Gateway (Socket.io phát cảnh báo)
│   │   ├── rates/                 # API Đồng bộ, Lịch sử & Đổi chế độ an ninh
│   │   └── auth/                  # Quản lý phiên Admin, HttpOnly JWT & Blacklist
│   ├── package.json & dist/
│   └── .env & .env.example
│
├── 📁 frontend/                   # [TV 4] Next.js SOC Monitoring Dashboard
│   ├── src/app/
│   │   ├── globals.css            # Dark Cybersecurity Design System
│   │   ├── layout.tsx             # Metadata & HTML container
│   │   └── page.tsx               # Giao diện SOC giám sát & Radar cảnh báo
│   └── package.json & .next/
│
└── 📁 docs/                       # Tài liệu báo cáo & Sơ đồ kiến trúc
    ├── ARCHITECTURE.md            # Thiết kế kiến trúc & cơ chế phòng thủ chiều sâu
    ├── DATA_FLOW.md               # Sơ đồ Sequence Diagram so sánh 2 giai đoạn
    └── REPORT_TEMPLATE.md         # Khung sườn báo cáo kỹ thuật môn học
```

---

## 💡 5. TỔNG KẾT VÀ GỢI Ý MỞ RỘNG (NẾU CẦN ĐIỂM TỐI ĐA)
1. **Dữ liệu thật từ SBV**: Nếu muốn cào live 100% từ `sbv.gov.vn`, TV1 có thể mở rộng file `fetcher/crawler.py` bằng `BeautifulSoup` và giữ bộ sinh giả lập hiện tại làm fallback.
2. **Triển khai máy ảo Kali**: TV2 có thể cài đặt VirtualBox chạy Kali Linux và chạy file `pentest/mitm_tamper.py` trên Kali để quay video demo đóng vai Hacker bên ngoài mạng LAN.
