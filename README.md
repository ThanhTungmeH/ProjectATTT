# 🛡️ ĐỒ ÁN: NGHIÊN CỨU RỦI RO AN TOÀN THÔNG TIN TRONG ĐỒNG BỘ DỮ LIỆU TỰ ĐỘNG (FINTECH) VÀ ĐỀ XUẤT GIẢI PHÁP PHÒNG VỆ TOÀN DIỆN

> **Chủ đề nghiên cứu:** An toàn thông tin luồng trao đổi máy-với-máy (M2M Data Synchronization) trong hệ thống tài chính Fintech.  
> **Kịch bản thực tế:** Tự động thu thập lãi suất thị trường liên ngân hàng (VNIBOR) từ Ngân hàng Nhà nước (SBV) / Vietstock về cơ sở dữ liệu nội bộ.  
> **Mô hình đối kháng:** **Red Team** (Khai thác 5 lỗ hổng OWASP API Security bằng `mitmproxy`) vs **Blue Team** (Kiến trúc phòng thủ đa lớp chủ động - Active Defense in Depth).

---

## 👥 1. BẢNG PHÂN CÔNG VAI TRÒ & TIẾN TRÌNH THỰC HIỆN (5 THÀNH VIÊN)

| Thành viên | Vai trò chính | Thư mục | Nhiệm vụ cụ thể | Thứ tự GitHub |
| :--- | :--- | :--- | :--- | :--- |
| **Thành viên 4** | **Backend Core** | [`backend/`](./backend/) | Khởi tạo NestJS, thiết kế PostgreSQL 16 (Docker), viết API nhận dữ liệu thô, tích hợp Redis Rate Limit và Hệ thống gửi Mail Báo động An ninh (SMTP / Mailpit). | **Bước 1 (Làm đầu tiên)** |
| **Thành viên 5** | **Frontend** | [`frontend/`](./frontend/) | Dựng Next.js Dashboard, tích hợp Socket.io nhận cảnh báo real-time, cấu hình Content Security Policy (CSP) & HttpOnly Cookie. | **Bước 2 (Song song TV4)** |
| **Thành viên 1** | **Data Engineer** | [`fetcher/`](./fetcher/) | Viết script Python cào lãi suất, giả lập biến động theo phút (Semi-Mock), cấu hình Cronjob bắn dữ liệu và đa kênh dự phòng (Redundancy). | **Bước 3 (Sau TV4)** |
| **Thành viên 2** | **Red Team (Hacker)** | [`pentest/`](./pentest/) | Cài đặt Kali Linux / mitmproxy, thực hiện ARP Spoofing + mitmproxy sửa lãi suất, test Replay, DoS, XSS và BOLA/BFLA; quay video minh chứng (Không dùng Burp Suite). | **Bước 4 (Khi luồng thô chạy)** |
| **Thành viên 3** | **Security Engineer** | [`backend/src/security/`](./backend/src/security/) | Triển khai chữ ký số bất đối xứng ECDSA (P-256), Timestamp, Redis Nonce cho cả Python và NestJS; viết RolesGuard kiểm tra RBAC và Sanitization chống Stored XSS. | **Bước 5 (Vá toàn bộ hệ thống)** |

---

## 🏗️ 2. KIẾN TRÚC HỆ THỐNG & TECH STACK

1. **Data Fetcher Producer (Python + Cronjob)**:
   - Cơ chế **Semi-Mock**: Dùng lãi suất thực tế của SBV làm gốc, tạo biên độ dao động vi mô ($\pm 0.04\%$) mỗi phút để luồng dữ liệu liên tục chảy vào hệ thống.
   - Giữ **ECDSA Private Key** (`secp256r1`) để ký lên thông điệp chuẩn hóa Canonical JSON.
   - Đa đường truyền dự phòng (**Multi-Channel Redundancy**): Hỗ trợ kênh chính (Primary Wi-Fi) và kênh phụ (Backup 4G).
2. **Backend API Gateway (NestJS 12 + TypeScript)**:
   - Tiếp nhận dữ liệu, xử lý nghiệp vụ tài chính, ghi nhận nhật ký tấn công (`security_alerts`).
   - Tích hợp **Custom Logger** tuân thủ watermark: `TELE: @knddqh [<TIMESTAMP>] [<TAG>] <LOG> TELE: @knddqh`.
3. **Cơ sở dữ liệu & Bộ nhớ đệm (Chạy hoàn toàn trong Docker)**:
   - **PostgreSQL 16** (`attt-postgres` - Port `5432`): Lưu trữ lịch sử lãi suất và bảng kiểm toán an ninh.
   - **Redis 7** (`attt-redis` - Port `6379`): Lưu vết Nonce vé 1 lần (TTL 30s), bộ đếm giới hạn lưu lượng (Rate Limiter), và Token Blacklist.
4. **Frontend SOC Dashboard (Next.js 16 + Socket.io)**:
   - Hiển thị biểu đồ cột biến động lãi suất liên ngân hàng theo thời gian thực.
   - Radar giám sát an ninh (Security Operations Center) nhấp nháy chuông báo động đỏ ngay lập tức khi phát hiện xâm nhập.
   - Cấu hình HttpOnly Cookie cho JWT Admin Session và CSP nghiêm ngặt.
5. **Môi trường Kiểm thử Xâm nhập (Kali Linux / mitmproxy)**:
   - Sử dụng duy nhất **mitmproxy** (`mitmdump`) và Python scripting để tự động hóa tấn công luồng máy-với-máy. Đã loại bỏ hoàn toàn Burp Suite.

---

## ⚔️ 3. NĂM KỊCH BẢN TẤN CÔNG THỰC NGHIỆM (RED TEAM) & GIẢI PHÁP PHÒNG THỦ (BLUE TEAM)

| STT | Kịch Bản Tấn Công (Red Team) | Công cụ / Cơ chế Khai thác | Hậu quả ở Phase 1 (Vulnerable) | Giải pháp Phòng thủ (Blue Team Phase 3) |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **Data Tampering** (Thao túng dữ liệu) | `mitmproxy` script (`mitm_tamper.py`) chặn `POST /api/rates/sync`, sửa lãi suất ON từ ~4.8% lên **18.50%**. | Server nhận dữ liệu giả mạo, ghi đè vào DB $\rightarrow$ Sai lệch tính toán tài chính. | **Chữ ký số bất đối xứng ECDSA (P-256)**. Python giữ Private Key, NestJS giữ Public Key. Sai lệch 1 bit $\rightarrow$ Chữ ký sai $\rightarrow$ HTTP 401 Unauthorized. |
| **2** | **Replay Attack** (Tấn công phát lại) | Script `replay_attack.py` bắt giữ gói tin cũ hợp lệ và bắn lại nhiều lần vào API. | Ghi đè dữ liệu cũ lên mới, phá vỡ tính lũy đẳng (Idempotency). | **Timestamp $\le 30$s + Redis Nonce (UUIDv4)**. Nonce lưu Redis với cờ nguyên tử `NX` và `TTL=30s`. Phát lại gói tin sẽ bị chặn với HTTP 403 Forbidden. |
| **3** | **L7 DoS** (Từ chối dịch vụ tầng ứng dụng) | Script `dos_flood.py` xả lũ hàng chục request/giây để làm nghẽn CPU giải mã chữ ký. | CPU Server tăng vọt 100%, nghẽn hệ thống không xử lý được request hợp lệ. | **Redis Rate Limiter** tại cửa ngõ. Kiểm tra bộ đếm trên RAM trong microsecond trước khi chạm tới tầng giải mã chữ ký $\rightarrow$ HTTP 429 Too Many Requests. |
| **4** | **Stored XSS** (Mã độc chéo trang lưu trữ) | Script `mitm_xss.py` tiêm `<script>` độc hại vào trường `source` khi lưu nhật ký lỗi. | Mã JavaScript lưu vào DB. Khi Admin mở Dashboard xem log, script chạy ngầm đánh cắp phiên. | **Input Sanitization** lọc sạch thẻ độc + **Content Security Policy (CSP)** + **HttpOnly Cookie** chống JavaScript đọc trộm JWT token. |
| **5** | **BOLA / BFLA** (Leo thang đặc quyền API) | Script `mitm_bola.py` dùng token User thường, gửi payload sửa đổi `{"role": "ADMIN"}`. | Server chấp nhận role từ client $\rightarrow$ Hacker chiếm quyền quản trị viên Admin. | **NestJS RBAC Guard** (`RolesGuard`). Kiểm tra quyền hạn từ Claims của JWT $\rightarrow$ Từ chối với HTTP 403 Forbidden. |

---

## 🚀 4. HƯỚNG DẪN KHỞI CHẠY HỆ THỐNG VÀ THỰC HIỆN DEMO

### Bước 0: Bật Hạ tầng Docker (PostgreSQL 16 & Redis 7)
Mở PowerShell tại thư mục `D:\ATTT`:
```powershell
docker compose up -d
```
*Kiểm tra:* `docker ps` sẽ thấy container `attt-postgres` (port 5432) và `attt-redis` (port 6379) đang ở trạng thái **healthy**.

---

### Bước 1: Khởi động 3 Dịch vụ Hệ thống
Mở 3 cửa sổ Terminal riêng biệt:

- **Terminal 1: Chạy Backend NestJS (Cổng 3001)**
  ```powershell
  cd D:\ATTT\backend
  npm run start:dev
  ```

- **Terminal 2: Chạy Frontend SOC Dashboard (Cổng 3000)**
  ```powershell
  cd D:\ATTT\frontend
  npm run dev
  ```
  👉 Mở trình duyệt truy cập: **`http://localhost:3000`**

- **Terminal 3: Chạy Data Fetcher (Python)**
  ```powershell
  cd D:\ATTT\fetcher
  python client.py --vulnerable
  ```
  *(Trên Dashboard, biểu đồ lãi suất VNIBOR bắt đầu hiển thị và tự động cập nhật mỗi 10 giây).*

---

### Bước 2: Thực hiện Demo Tấn công Red Team

Mở **Terminal thứ 4** tại thư mục `D:\ATTT\pentest`:

#### Kịch bản 1: Thao túng dữ liệu (Data Tampering)
- **Trên Windows / Kali Linux với mitmproxy:**
  ```powershell
  mitmdump -s mitm_tamper.py -p 8080
  ```
- **Hoặc chạy kiểm thử nhanh dạng Standalone:**
  ```powershell
  python mitm_tamper.py
  ```

#### Kịch bản 2: Tấn công phát lại (Replay Attack)
```powershell
python replay_attack.py --count 3 --with-headers
```

#### Kịch bản 3: Tấn công L7 DoS (Quá tải CPU)
```powershell
python dos_flood.py --count 30 --threads 5
```
*(Quan sát: 15 request đầu chạm ngưỡng, 15 request sau bị Redis Rate Limiter chặn đứng tức thì với HTTP 429).*

#### Kịch bản 4: Tấn công Stored XSS
```powershell
python mitm_xss.py
```

#### Kịch bản 5: Tấn công Leo thang đặc quyền (BOLA / BFLA)
```powershell
python mitm_bola.py
```

---

### Bước 3: Kích hoạt Lá chắn Phòng vệ Chủ động (Blue Team)
1. Trên giao diện Dashboard `http://localhost:3000`, bấm nút **"Kích hoạt Phase 3 (Bật Lá Chắn ECDSA)"**.
2. Chuyển Data Fetcher sang chế độ bảo vệ:
   ```powershell
   python client.py --protected --redundant
   ```
3. Chạy lại bất kỳ kịch bản tấn công nào ở Bước 2:
   - Mọi hành vi xâm nhập lập tức bị chặn đứng.
   - Radar an ninh trên Dashboard nháy chuông đỏ cảnh báo theo thời gian thực.
   - Bảng nhật ký `security_alerts` trong PostgreSQL ghi nhận đầy đủ IP và chi tiết gói tin vi phạm.
   - Hệ thống tự động gửi thư điện tử (Email) báo động đỏ tới hộp thư quản trị viên (Xem trực quan tại Webmail: http://localhost:8025).

---

## 📋 5. QUY CHUẨN ĐỊNH DẠNG LOG WATERMARK BẢN QUYỀN (@knddqh)
Toàn bộ mã nguồn Backend, Data Fetcher, Pentest và tệp `batch_progress.log` đều áp dụng nghiêm ngặt định dạng:
```
TELE: @knddqh [<TIMESTAMP>] [<THREAD/TAG>] <NỘI DUNG LOG CHI TIẾT> TELE: @knddqh
```
*Bảo đảm tính toàn vẹn và nhận diện quyền sở hữu đồ án trong suốt vòng đời vận hành.*
