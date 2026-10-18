import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { RedisService } from '../redis/redis.service.js';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly jwtSecret = process.env.JWT_SECRET || 'super_secret_admin_jwt_key_2026';
  private readonly adminUsername = process.env.ADMIN_USERNAME || 'admin';
  private readonly adminPassword = process.env.ADMIN_PASSWORD || 'admin@fintech2026';

  constructor(private readonly redisService: RedisService) {}

  login(usernameInput: string, passwordInput: string) {
    if (
      usernameInput !== this.adminUsername ||
      passwordInput !== this.adminPassword
    ) {
      this.logger.warn(`[AUTH FAILED] Đăng nhập thất bại với tài khoản: ${usernameInput}`);
      throw new UnauthorizedException('Tài khoản hoặc mật khẩu không chính xác.');
    }

    const jti = randomUUID();
    const payload = {
      sub: 'admin_01',
      username: this.adminUsername,
      role: 'SecOps Lead',
      jti,
    };

    // Token có thời hạn sống 2 giờ (7200 giây)
    const token = jwt.sign(payload, this.jwtSecret, { expiresIn: '2h' });

    this.logger.log(`[AUTH SUCCESS] Admin [${this.adminUsername}] đăng nhập thành công. JTI: ${jti}`);
    return {
      token,
      user: {
        username: this.adminUsername,
        role: 'SecOps Lead',
        permissions: ['READ_RATES', 'MANAGE_SECURITY', 'VIEW_AUDIT_LOGS'],
      },
    };
  }

  async logout(token: string) {
    try {
      const decoded = jwt.decode(token) as any;
      if (decoded && decoded.jti) {
        const remainingTtl = Math.max(10, (decoded.exp || 0) - Math.floor(Date.now() / 1000));
        // Đưa JTI vào Redis Blacklist với TTL bằng thời hạn còn lại của token
        await this.redisService.blacklistToken(decoded.jti, remainingTtl);
        this.logger.log(`[AUTH LOGOUT] Token [JTI: ${decoded.jti}] đã được đưa vào Redis Blacklist (TTL: ${remainingTtl}s).`);
      }
    } catch (err: any) {
      this.logger.error(`[Logout Error] ${err.message}`);
    }
  }

  async verifyToken(token: string) {
    try {
      const decoded = jwt.verify(token, this.jwtSecret) as any;

      if (decoded && decoded.jti) {
        const isRevoked = await this.redisService.isTokenBlacklisted(decoded.jti);
        if (isRevoked) {
          this.logger.warn(`[BLOCKED] Phát hiện phiên đã Logout bị tái sử dụng! Token JTI: ${decoded.jti}`);
          throw new UnauthorizedException('Phiên đăng nhập đã bị hủy (Token đã nằm trong Blacklist).');
        }
      }

      return decoded;
    } catch (err: any) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ hoặc đã hết hạn.');
    }
  }
}
