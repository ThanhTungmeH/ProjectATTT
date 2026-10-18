"""
Data Fetcher Client:
Chạy ngầm định kỳ crawl dữ liệu lãi suất và push API lên NestJS.
Hỗ trợ chuyển đổi giữa 2 chế độ:
- Phase 1: Vulnerable (Không ký, không timestamp, không nonce)
- Phase 3: Protected (HMAC-SHA256 + Unix Timestamp + UUID Nonce)
"""
import os
import sys
import time
import uuid
import hmac
import hashlib
import json
import requests
from dotenv import load_dotenv

from crawler import fetch_interbank_rates

load_dotenv()

BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:3001/api/rates/sync")
SECRET_KEY = os.getenv("SECRET_KEY", "fintech_super_secret_hmac_key_2026")
CRAWL_INTERVAL = int(os.getenv("CRAWL_INTERVAL_SECONDS", "10"))
ENABLE_SECURITY_ENV = os.getenv("ENABLE_SECURITY", "false").lower() == "true"


def compute_hmac_signature(secret: str, timestamp: int, nonce: str, canonical_body: str) -> str:
    """
    Tạo chữ ký số HMAC-SHA256 trên chuỗi chuẩn hóa:
    message = f"{timestamp}:{nonce}:{canonical_body}"
    """
    message = f"{timestamp}:{nonce}:{canonical_body}"
    signature = hmac.new(
        key=secret.encode("utf-8"),
        msg=message.encode("utf-8"),
        digestmod=hashlib.sha256
    ).hexdigest()
    return signature


def send_sync_request(payload: dict, protected: bool = False):
    """
    Đóng gói và gửi payload đến Backend API.
    """
    # Chuẩn hóa JSON: sắp xếp key và loại bỏ khoảng trắng dư thừa
    canonical_body = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)

    headers = {
        "Content-Type": "application/json; charset=utf-8"
    }

    if protected:
        timestamp = int(time.time())
        nonce = str(uuid.uuid4())
        signature = compute_hmac_signature(SECRET_KEY, timestamp, nonce, canonical_body)

        headers["x-signature"] = signature
        headers["x-timestamp"] = str(timestamp)
        headers["x-nonce"] = nonce

        print(f"\n[SECURE PUSH] Time: {timestamp} | Nonce: {nonce[:8]}... | Sig: {signature[:12]}...")
    else:
        print(f"\n[VULNERABLE PUSH] Sending raw plaintext payload (No HMAC, No Nonce, No Timestamp)...")

    try:
        response = requests.post(
            BACKEND_URL,
            data=canonical_body.encode("utf-8"),
            headers=headers,
            timeout=5
        )
        print(f"Status Code: {response.status_code}")
        try:
            print("Response:", json.dumps(response.json(), indent=2, ensure_ascii=False))
        except Exception:
            print("Response Text:", response.text)
    except requests.exceptions.ConnectionError:
        print(f"[!] Không thể kết nối tới Backend tại: {BACKEND_URL}. Hãy đảm bảo NestJS đã khởi động.")
    except Exception as e:
        print(f"[!] Lỗi khi gửi dữ liệu: {e}")


def run_loop(protected: bool):
    mode_name = "PHASE 3 (PROTECTED)" if protected else "PHASE 1 (VULNERABLE)"
    print("=" * 60)
    print(f"  DATA FETCHER AGENT ĐANG KHỞI CHẠY Ở CHẾ ĐỘ: {mode_name}")
    print(f"  Target URL: {BACKEND_URL}")
    print(f"  Chu kỳ: {CRAWL_INTERVAL} giây / lần")
    print("=" * 60)

    while True:
        try:
            payload = fetch_interbank_rates()
            send_sync_request(payload, protected=protected)
            time.sleep(CRAWL_INTERVAL)
        except KeyboardInterrupt:
            print("\n[i] Đã dừng Fetcher Agent.")
            sys.exit(0)


if __name__ == "__main__":
    # Cho phép override chế độ bảo mật qua đối số dòng lệnh:
    # python client.py --vulnerable
    # python client.py --protected
    is_protected = ENABLE_SECURITY_ENV

    if "--protected" in sys.argv:
        is_protected = True
    elif "--vulnerable" in sys.argv:
        is_protected = False

    run_loop(protected=is_protected)
