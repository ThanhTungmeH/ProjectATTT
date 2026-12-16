import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private isConnected = false;

  // Fallback bộ nhớ tạm (In-memory fallback) nếu Docker/Redis chưa bật
  // giúp quá trình phát triển & demo không bao giờ bị crash
  private fallbackMemoryMap = new Map<string, { value: string; expiresAt: number }>();
  private fallbackRateLimitMap = new Map<string, { count: number; expiresAt: number }>();

  async onModuleInit() {
    const host = process.env.REDIS_HOST || 'localhost';
    const port = parseInt(process.env.REDIS_PORT || '6379', 10);

    try {
      this.client = new Redis({
        host,
        port,
        retryStrategy: (times: number) => {
          if (times > 3) {
            this.logger.warn(`[Redis] Không kết nối được sau 3 lần thử -> Chuyển sang chế độ In-Memory Fallback.`);
            return null; // Dừng retry, dùng fallback
          }
          return Math.min(times * 500, 2000);
        },
        maxRetriesPerRequest: 1,
        lazyConnect: true,
      });

      this.client.on('connect', () => {
        this.isConnected = true;
        this.logger.log(`[Redis] Đã kết nối thành công tới Redis tại ${host}:${port}`);
      });

      this.client.on('error', (err: any) => {
        this.isConnected = false;
        this.logger.warn(`[Redis Warning] Lỗi kết nối Redis: ${err?.message}. Đang dùng In-Memory Fallback.`);
      });

      await this.client.connect().catch((err: any) => {
        this.logger.warn(`[Redis Warning] Chưa bật Redis (${err?.message}) -> Đang hoạt động ở chế độ In-Memory Fallback.`);
      });
    } catch (e: any) {
      this.logger.warn(`[Redis Init Error] ${e?.message} -> Sử dụng In-Memory Fallback.`);
    }
  }

  async onModuleDestroy() {
    if (this.client && this.isConnected) {
      await this.client.quit();
    }
  }

  /**
   * Đăng ký Nonce vào Redis với TTL.
   * Sử dụng lệnh SET nonce:<id> "1" EX ttl NX để đảm bảo tính nguyên tử.
   * @returns true nếu Nonce hợp lệ (chưa từng xuất hiện); false nếu Nonce đã bị dùng lại (Replay Attack)
   */
  async checkAndSetNonce(nonce: string, ttlSeconds = 30): Promise<boolean> {
    const key = `nonce:${nonce}`;

    if (this.isConnected && this.client) {
      try {
        const result = await this.client.set(key, '1', 'EX', ttlSeconds, 'NX');
        return result === 'OK';
      } catch (err: any) {
        this.logger.error(`[Redis Error] Lỗi khi set Nonce: ${err.message}`);
      }
    }

    // Fallback: In-memory store
    const now = Date.now();
    this.cleanExpiredFallbackKeys();

    if (this.fallbackMemoryMap.has(key)) {
      const entry = this.fallbackMemoryMap.get(key)!;
      if (entry.expiresAt > now) {
        return false; // Nonce đã tồn tại và còn hạn -> Phát hiện Replay!
      }
    }

    this.fallbackMemoryMap.set(key, {
      value: '1',
      expiresAt: now + ttlSeconds * 1000,
    });
    return true;
  }

  /**
   * Tăng bộ đếm Rate Limit cho IP/Endpoint với TTL
   * @returns số lượng request hiện tại trong cửa sổ
   */
  async incrementRateLimit(key: string, windowSeconds = 10): Promise<number> {
    if (this.isConnected && this.client) {
      try {
        const count = await this.client.incr(key);
        if (count === 1) {
          await this.client.expire(key, windowSeconds);
        }
        return count;
      } catch (err: any) {
        this.logger.error(`[Redis Error] Lỗi khi thực hiện rate limit incr: ${err.message}`);
      }
    }

    // Fallback: In-memory counter
    const now = Date.now();
    const entry = this.fallbackRateLimitMap.get(key);

    if (!entry || entry.expiresAt <= now) {
      this.fallbackRateLimitMap.set(key, {
        count: 1,
        expiresAt: now + windowSeconds * 1000,
      });
      return 1;
    }

    entry.count += 1;
    return entry.count;
  }

  /**
   * Đưa Token ID (JTI) vào Blacklist khi Admin Logout
   */
  async blacklistToken(tokenOrJti: string, ttlSeconds = 86400): Promise<void> {
    const key = `blacklist:${tokenOrJti}`;
    if (this.isConnected && this.client) {
      try {
        await this.client.set(key, 'revoked', 'EX', ttlSeconds);
        return;
      } catch (err: any) {
        this.logger.error(`[Redis Error] Lỗi khi blacklist token: ${err.message}`);
      }
    }

    this.fallbackMemoryMap.set(key, {
      value: 'revoked',
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  /**
   * Kiểm tra Token có nằm trong Blacklist hay không
   */
  async isTokenBlacklisted(tokenOrJti: string): Promise<boolean> {
    const key = `blacklist:${tokenOrJti}`;
    if (this.isConnected && this.client) {
      try {
        const result = await this.client.get(key);
        return result === 'revoked';
      } catch (err: any) {
        this.logger.error(`[Redis Error] Lỗi khi check blacklist: ${err.message}`);
      }
    }

    const entry = this.fallbackMemoryMap.get(key);
    if (!entry) return false;
    if (entry.expiresAt < Date.now()) {
      this.fallbackMemoryMap.delete(key);
      return false;
    }
    return entry.value === 'revoked';
  }

  private cleanExpiredFallbackKeys() {
    const now = Date.now();
    for (const [key, item] of this.fallbackMemoryMap.entries()) {
      if (item.expiresAt <= now) {
        this.fallbackMemoryMap.delete(key);
      }
    }
    for (const [key, item] of this.fallbackRateLimitMap.entries()) {
      if (item.expiresAt <= now) {
        this.fallbackRateLimitMap.delete(key);
      }
    }
  }
}
