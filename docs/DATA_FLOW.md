# SƠ ĐỒ LUỒNG DỮ LIỆU & QUY TRÌNH XÁC THỰC (DATA FLOW)

## 1. Luồng Giai đoạn 1: Hệ thống dễ bị tổn thương (Vulnerable Baseline)

```mermaid
sequenceDiagram
    autonumber
    participant Fetcher as Python Fetcher
    participant Attacker as Hacker (mitmproxy)
    participant Nest as NestJS Backend
    participant Dashboard as Next.js Dashboard

    Note over Fetcher,Nest: Không có ECDSA, Nonce, Timestamp
    Fetcher->>Attacker: POST /api/rates/sync (rates: 4.85%)
    Note over Attacker: Hacker can thiệp sửa 4.85% -> 18.50%
    Attacker->>Nest: POST /api/rates/sync (rates: 18.50% tampered)
    Nest->>Nest: Lưu số liệu giả mạo vào Database
    Nest-->>Attacker: 200 OK
    Nest->>Dashboard: Cập nhật biểu đồ lãi suất dị thường (18.50%)
```

---

## 2. Luồng Giai đoạn 3: Hệ thống có phòng thủ (Blue Team Defense)

```mermaid
sequenceDiagram
    autonumber
    participant Fetcher as Python Fetcher
    participant Attacker as Hacker (mitmproxy)
    participant Nest as NestJS Security Guard
    participant Redis as Redis Cache
    participant Dashboard as Next.js Dashboard

    Note over Fetcher: Tạo Nonce (UUID), Timestamp (Now)<br/>Ký ECDSA (P-256 + SHA-256) trên Canonical Body
    Fetcher->>Attacker: POST với Headers (x-signature, x-timestamp, x-nonce)

    alt Kịch bản 1: Hacker sửa Payload
        Note over Attacker: Sửa rate từ 4.85% -> 18.50%
        Attacker->>Nest: Gửi gói tin đã bị sửa
        Nest->>Nest: Bước 1: Check Timestamp (|now - ts| <= 30s) -> Hợp lệ
        Nest->>Redis: Bước 2: Check & Set Nonce (NX EX 30) -> Hợp lệ
        Nest->>Nest: Bước 3: Xác minh chữ ký ECDSA bằng Public Key
        Note over Nest: Chữ ký không khớp với x-signature!
        Nest-->>Attacker: 401 Unauthorized (Invalid Signature)
        Nest->>Dashboard: Phát tín hiệu cảnh báo đỏ (TAMPERING DETECTED)
    else Kịch bản 2: Hacker phát lại gói tin cũ (Replay Attack)
        Note over Attacker: Bắn lại gói tin của 10 phút trước
        Attacker->>Nest: Gửi gói tin cũ
        Nest->>Nest: Bước 1: Check Timestamp (|now - ts| > 30s)
        Note over Nest: Timestamp đã quá hạn!
        Nest-->>Attacker: 403 Forbidden (Timestamp Expired)
        Nest->>Dashboard: Phát tín hiệu cảnh báo đỏ (REPLAY ATTACK DETECTED)
    else Gói tin Hợp lệ (Legitimate Flow)
        Fetcher->>Nest: Gửi gói tin nguyên bản
        Nest->>Nest: Check Timestamp -> OK
        Nest->>Redis: Check & Set Nonce -> OK
        Nest->>Nest: Check ECDSA Signature -> MATCH
        Nest->>Nest: Lưu dữ liệu sạch vào Database
        Nest-->>Fetcher: 200 OK (Sync Successful)
        Nest->>Dashboard: Cập nhật biểu đồ lãi suất an toàn
    end
```
