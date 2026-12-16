import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { RedisService } from '../redis/redis.service.js';

@Injectable()
export class SecurityService implements OnModuleInit {
  private readonly logger = new Logger(SecurityService.name);
  private ecdsaPublicKeyPem: string = '';

  constructor(private readonly redisService: RedisService) {}

  onModuleInit() {
    this.loadPublicKey();
  }

  private loadPublicKey() {
    // 1. Kiểm tra qua biến môi trường
    if (process.env.ECDSA_PUBLIC_KEY) {
      this.ecdsaPublicKeyPem = process.env.ECDSA_PUBLIC_KEY;
      this.logger.log('[Security] Đã tải ECDSA Public Key từ biến môi trường.');
      return;
    }

    // 2. Tìm tệp keys/ecdsa_public_key.pem
    const possiblePaths = [
      path.resolve(process.cwd(), 'keys', 'ecdsa_public_key.pem'),
      path.resolve(process.cwd(), '..', 'backend', 'keys', 'ecdsa_public_key.pem'),
      path.resolve(process.cwd(), '..', 'fetcher', 'keys', 'ecdsa_public_key.pem'),
      'D:\\ATTT\\backend\\keys\\ecdsa_public_key.pem',
    ];

    for (const p of possiblePaths) {
      if (fs.existsSync(p)) {
        try {
          this.ecdsaPublicKeyPem = fs.readFileSync(p, 'utf8');
          this.logger.log(`[Security] Đã tải ECDSA Public Key từ tệp: ${p}`);
          return;
        } catch (e: any) {
          this.logger.warn(`[Security] Lỗi khi đọc tệp khóa: ${p}: ${e.message}`);
        }
      }
    }

    this.logger.warn(
      '[Security Warning] Không tìm thấy tệp ECDSA Public Key. Vui lòng kiểm tra thư mục keys/ hoặc biến ECDSA_PUBLIC_KEY.',
    );
  }

  /**
   * Chuẩn hóa đối tượng JSON theo chuẩn Canonical JSON:
   * 1. Sắp xếp các keys theo thứ tự từ điển (alphabetical sort).
   * 2. Loại bỏ toàn bộ khoảng trắng dư thừa.
   * Đảm bảo tính toán chữ ký khớp 100% với Python json.dumps(obj, sort_keys=True, separators=(',', ':'))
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
   * Xác minh chữ ký số bất đối xứng ECDSA (SECP256R1 / prime256v1 + SHA256)
   * Thông điệp ký: `${timestamp}:${nonce}:${canonicalBody}`
   * Chữ ký: Base64 DER encoding từ Python client
   */
  verifyEcdsaSignature(
    signatureBase64: string,
    timestamp: number | string,
    nonce: string,
    canonicalBody: string,
  ): { valid: boolean; error?: string } {
    if (!this.ecdsaPublicKeyPem) {
      this.loadPublicKey();
      if (!this.ecdsaPublicKeyPem) {
        return { valid: false, error: 'Chưa cấu hình ECDSA Public Key trên Backend Server.' };
      }
    }

    if (!signatureBase64 || signatureBase64.trim().length === 0) {
      return { valid: false, error: 'Chữ ký rỗng (Missing ECDSA signature).' };
    }

    try {
      const message = `${timestamp}:${nonce}:${canonicalBody}`;
      const verify = crypto.createVerify('SHA256');
      verify.update(message, 'utf8');

      const isValid = verify.verify(
        this.ecdsaPublicKeyPem,
        signatureBase64.trim(),
        'base64',
      );

      return { valid: isValid };
    } catch (err: any) {
      return { valid: false, error: `Lỗi giải mã chữ ký ECDSA: ${err?.message}` };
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
        reason: `Gói tin quá hạn hoặc lệch giờ: độ lệch ${drift}s vượt ngưỡng cho phép ${maxToleranceSeconds}s.`,
        driftSeconds: drift,
      };
    }

    return { valid: true, driftSeconds: drift };
  }

  /**
   * Kiểm tra và đánh dấu Nonce trên Redis (chống Replay Attack trong cùng cửa sổ 30s)
   */
  async verifyNonce(nonceHeader: string | undefined, ttlSeconds = 30): Promise<{ valid: boolean; reason?: string }> {
    if (!nonceHeader || nonceHeader.trim().length === 0) {
      return { valid: false, reason: 'Thiếu header x-nonce trong gói tin.' };
    }

    const isUnique = await this.redisService.checkAndSetNonce(nonceHeader.trim(), ttlSeconds);
    if (!isUnique) {
      return {
        valid: false,
        reason: `Phát hiện Replay Attack: Nonce [${nonceHeader}] đã được sử dụng trước đó trong cửa sổ ${ttlSeconds}s!`,
      };
    }

    return { valid: true };
  }
}
