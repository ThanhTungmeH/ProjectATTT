import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { RedisService } from '../redis/redis.service.js';
import { AlertGateway } from '../gateway/alert.gateway.js';
import { DatabaseService } from '../database/database.service.js';
import { MailService } from '../mail/mail.service.js';
import { SecurityGuard } from './security.guard.js';

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);

  // Cấu hình Rate Limit: tối đa 15 requests trong cửa sổ 10 giây cho mỗi IP
  private readonly maxRequests = 15;
  private readonly windowSeconds = 10;

  constructor(
    private readonly redisService: RedisService,
    private readonly alertGateway: AlertGateway,
    private readonly databaseService: DatabaseService,
    private readonly mailService: MailService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const clientIp = request.ip || request.connection?.remoteAddress || '127.0.0.1';
    const enforce =
      SecurityGuard.getSecurityEnforced() ||
      request.headers['x-enforce-security'] === 'true';

    // Nếu Phase 1 (Vulnerable Baseline): Không chặn lưu lượng -> Dễ bị L7 DoS quá tải CPU
    if (!enforce) {
      return true;
    }

    // Phase 3 (Blue Team Defense): Chặn đứng L7 DoS ngay tại RAM Redis trước khi chạm tầng giải mã ECDSA
    const key = `ratelimit:${clientIp}:rates_sync`;

    const currentCount = await this.redisService.incrementRateLimit(key, this.windowSeconds);

    if (currentCount > this.maxRequests) {
      this.logger.warn(
        `[RATE LIMIT TRIGGERED] IP [${clientIp}] đã gửi ${currentCount} requests trong ${this.windowSeconds}s (Vượt ngưỡng ${this.maxRequests}).`,
      );

      // Chỉ phát cảnh báo nếu chạm ngưỡng lần đầu tiên hoặc mỗi bội số 10 để tránh spam alert
      if (currentCount === this.maxRequests + 1 || currentCount % 10 === 0) {
        const alert = {
          id: `alt_${Date.now()}_${Math.random().toString(36).substring(7)}`,
          type: 'L7_DOS_ATTACK' as const,
          severity: 'HIGH' as const,
          message: `PHÁT HIỆN TẤN CÔNG L7 DOS (RATE LIMIT EXCEEDED)! IP [${clientIp}] đang xả lũ ${currentCount} req/${this.windowSeconds}s.`,
          details: {
            clientIp,
            requestCount: currentCount,
            threshold: this.maxRequests,
            windowSeconds: this.windowSeconds,
            targetPath: request.url,
          },
          timestamp: new Date().toISOString(),
        };

        await this.databaseService.saveAlert(alert);
        this.alertGateway.broadcastSecurityAlert(alert);
        void this.mailService.sendSecurityAlert(alert).catch(() => {});
      }

      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: 'Too Many Requests (L7 DoS Defense)',
          code: 'RATE_LIMIT_EXCEEDED',
          message: `Hệ thống phát hiện tần suất request bất thường từ IP ${clientIp}. Vui lòng thử lại sau ${this.windowSeconds} giây.`,
          retryAfter: this.windowSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
