import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import { RedisService } from '../redis/redis.service.js';

@Injectable()
export class SecurityService {
  private readonly logger = new Logger(SecurityService.name);
  private readonly secretKey = process.env.SECRET_KEY || 'fintech_super_secret_hmac_key_2026';

  constructor(private readonly redisService: RedisService) {}

  /**
   * Chuẩn hóa đối tượng JSON theo chuẩn Canonical JSON:
   * 1. Sắp xếp các keys theo thứ tự từ điển (alphabetical sort).
   * 2. Loại bỏ toàn bộ khoảng trắng dư thừa.
   * Đảm bảo tính toán mã băm SHA256 khớp 100% với Python json.dumps(obj, sort_keys=True, separators=(',', ':'))
   */
  canonicalize(obj: any): string {
    if (obj === null || typeof obj !== 'object') {
      return JSON.stringify(obj);
    }
    if (Array.isArray(obj)) {
      return '[' + obj.map((item) => this.canonicalize(item)).join(',') + ']';
    }
    const sortedKeys = Object.keys(obj).sort();
    const parts = sortedKeys.map((key) => {
      const val = this.canonicalize(obj[key]);
      return `${JSON.stringify(key)}:${val}`;
    });
    return '{' + parts.join(',') + '}';
  }

  /**
   * Tính toán chữ ký số HMAC-SHA256 trên chuỗi thông điệp chuẩn hóa:
   * message = `${timestamp}:${nonce}:${canonicalBody}`
   */
  computeHmac(timestamp: number | string, nonce: string, canonicalBody: string): string {
    const message = `${timestamp}:${nonce}:${canonicalBody}`;
    return crypto
      .createHmac('sha256', this.secretKey)
      .update(message, 'utf8')
      .digest('hex');
  }

  /**
   * So sánh chữ ký bằng crypto.timingSafeEqual để chống Timing Attack
   */
  verifySignature(
    providedSignature: string,
    timestamp: number | string,
    nonce: string,
    canonicalBody: string,
  ): { valid: boolean; expectedSignature: string } {
    const expectedSignature = this.computeHmac(timestamp, nonce, canonicalBody);

    try {
      const bufA = Buffer.from(providedSignature.toLowerCase(), 'utf8');
      const bufB = Buffer.from(expectedSignature.toLowerCase(), 'utf8');

      if (bufA.length !== bufB.length) {
        return { valid: false, expectedSignature };
      }

      const match = crypto.timingSafeEqual(bufA, bufB);
      return { valid: match, expectedSignature };
    } catch {
      return { valid: false, expectedSignature };
    }
  }

  /**
   * Kiểm tra độ lệch của Unix Timestamp (chống Replay Attack dạng gói tin cũ)
   * Ngưỡng mặc định: 30 giây
   */
  verifyTimestamp(
    timestampHeader: string | number | undefined,
    maxToleranceSeconds = 30,
  ): { valid: boolean; reason?: string; driftSeconds?: number } {
    if (!timestampHeader) {
      return { valid: false, reason: 'Thiếu header x-timestamp trong gói tin.' };
    }

    const ts = typeof timestampHeader === 'string' ? parseInt(timestampHeader, 10) : timestampHeader;
    if (isNaN(ts)) {
      return { valid: false, reason: 'Header x-timestamp không đúng định dạng Unix timestamp số.' };
    }

    const now = Math.floor(Date.now() / 1000);
    const drift = Math.abs(now - ts);

    if (drift > maxToleranceSeconds) {
      return {
        valid: false,
        reason: `Gói tin quá hạn hoặc lệch giờ: độ lệch ${drift}s vượt ngưỡng ${maxToleranceSeconds}s.`,
        driftSeconds: drift,
      };
    }

    return { valid: true, driftSeconds: drift };
  }

  /**
   * Kiểm tra và đánh dấu Nonce trên Redis (chống Replay Attack gói tin trong cùng cửa sổ 30s)
   */
  async verifyNonce(nonceHeader: string | undefined, ttlSeconds = 30): Promise<{ valid: boolean; reason?: string }> {
    if (!nonceHeader || nonceHeader.trim().length === 0) {
      return { valid: false, reason: 'Thiếu header x-nonce trong gói tin.' };
    }

    const isUnique = await this.redisService.checkAndSetNonce(nonceHeader.trim(), ttlSeconds);
    if (!isUnique) {
      return {
        valid: false,
        reason: `Phát hiện Replay Attack: Nonce [${nonceHeader}] đã được sử dụng trước đó!`,
      };
    }

    return { valid: true };
  }
}
