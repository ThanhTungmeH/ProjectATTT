# KIẾN TRÚC HỆ THỐNG & CƠ CHẾ PHÒNG THỦ CHIỀU SÂU (DEFENSE IN DEPTH)

## 1. Tổng quan Kiến trúc

```mermaid
graph TD
    subgraph Data Sources
        SBV[State Bank of Vietnam / Market]
    end

    subgraph Data Producer
        PythonFetcher["Python Fetcher Agent\n- Canonical JSON\n- ECDSA (P-256 + SHA-256)\n- Nonce (UUIDv4)\n- Unix Timestamp"]
    end

    subgraph Adversary / Pen-Test
        MITM["mitmproxy (Kali Linux)\n- Data Tampering (interest_rate)\n- Replay Attack"]
    end

    subgraph Core Defense Backend
        NestAPI["NestJS Backend API (Port 3001)"]
        SecMiddleware["Security Interceptor / Guard\n1. Timestamp Window (<= 30s)\n2. Redis Nonce Check (Single Use)\n3. ECDSA P-256 Signature Verify"]
        Redis["Redis (Port 6379)\n- Nonce Cache (TTL=30s)\n- JWT Blacklist"]
        DB["In-Memory / Database Store\n- Interbank Rate History\n- Security Event Audit Logs"]
        Gateway["WebSocket / SSE Gateway\n- Real-time Alert Dispatcher"]
    end

    subgraph Admin Interface
        NextDashboard["Next.js Admin Dashboard (Port 3000)\n- Real-time Rate Chart\n- Attack Alert Notifications\n- Admin Session (HttpOnly JWT)"]
    end

    SBV --> PythonFetcher
    PythonFetcher -.->|HTTP Request| MITM
    MITM -.->|Tampered / Replayed| NestAPI
    PythonFetcher ==>|Direct Legitimate Traffic| NestAPI

    NestAPI --> SecMiddleware
    SecMiddleware <--> Redis
    SecMiddleware --> DB
    SecMiddleware -->|Trigger Alert| Gateway
    Gateway ==>|Push Alerts| NextDashboard
    DB --> NextDashboard
```

---

## 2. Các lớp phòng thủ (Defense in Depth)

### 2.1. Chống Thao túng dữ liệu (Data Tampering) bằng ECDSA (SECP256R1 / P-256 + SHA-256)
- **Cặp khóa bất đối xứng:** Python Fetcher giữ **ECDSA Private Key** (`ecdsa_private_key.pem`) để ký gói tin; NestJS Backend chỉ giữ **ECDSA Public Key** (`ecdsa_public_key.pem`) để xác minh.
- **Chuẩn hóa dữ liệu (Canonical JSON):** Các key được sắp xếp theo thứ tự từ điển (`sort_keys=True`), loại bỏ ký tự trắng dư thừa để đảm bảo tính toán đồng nhất ở cả 2 ngôn ngữ.
- **Dữ liệu ký (Signature Message):**
  $$\text{Message} = \text{Timestamp} + ":" + \text{Nonce} + ":" + \text{CanonicalBody}$$
- **Kiểm định:** Khi NestJS nhận gói tin, nó trích xuất `x-signature` (Base64 DER) và xác minh chữ ký bằng Public Key (`crypto.createVerify('SHA256')`). Sai lệch dù chỉ 1 bit sẽ bị từ chối với HTTP 401.

### 2.2. Chống Tấn công Phát lại (Replay Attack) bằng Timestamp + Nonce + Redis
- **Bước 1 (Timestamp Validation):**
  - Server lấy thời gian hiện tại: `now = Math.floor(Date.now() / 1000)`.
  - Độ lệch cho phép: $|\text{now} - \text{timestamp}| \le 30 \text{ giây}$.
  - Nếu gói tin cũ hơn 30s hoặc đến từ tương lai quá 30s: **Từ chối ngay lập tức**.
- **Bước 2 (Nonce Validation qua Redis):**
  - Khóa lưu trữ: `nonce:<uuid>`.
  - Thực hiện lệnh nguyên tử: `SET nonce:<uuid> "1" EX 30 NX`.
  - `NX` (Not Exists): Chỉ ghi thành công nếu Nonce chưa từng xuất hiện.
  - `EX 30`: TTL đúng bằng 30 giây. Sau 30s, gói tin đó nếu bị bắn lại sẽ bị chặn bởi lớp Timestamp, do đó Redis không bao giờ bị tràn bộ nhớ!

### 2.3. Bảo mật Quản trị viên (Admin Session)
- **Token Storage:** JWT lưu trong `HttpOnly`, `SameSite=Strict`, `Secure` Cookie -> Hacker không thể đọc qua JavaScript độc hại (Anti-XSS).
- **Cơ chế Logout an toàn:** Khi Admin bấm đăng xuất, Token ID (JTI) được lưu vào Redis Blacklist với thời gian sống bằng thời gian còn lại của JWT. Mọi request dùng lại token này đều bị từ chối.
