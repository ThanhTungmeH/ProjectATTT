import { Injectable, UnauthorizedException, ForbiddenException, Logger } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { RedisService } from '../redis/redis.service.js';
import { SecurityGuard } from '../security/security.guard.js';
import { AlertGateway } from '../gateway/alert.gateway.js';
import { DatabaseService } from '../database/database.service.js';
import { MailService } from '../mail/mail.service.js';

const jwtLib: any = (jwt as any)?.default || jwt;

export interface UserAccount {
  id: string;
  username: string;
  role: 'ADMIN' | 'USER';
  email: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly jwtSecret = process.env.JWT_SECRET || 'super_secret_admin_jwt_key_2026';

  constructor(
    private readonly redisService: RedisService,
    private readonly alertGateway: AlertGateway,
    private readonly databaseService: DatabaseService,
    private readonly mailService: MailService,
  ) {}

  login(usernameInput: string, passwordInput: string) {
    let role: 'ADMIN' | 'USER' | null = null;
    let userId = '';
    let email = '';

    if (usernameInput === 'admin' && (passwordInput === 'admin@fintech2026' || passwordInput === 'admin')) {
      role = 'ADMIN';
      userId = 'usr_admin_01';
      email = 'admin@fintech.bank';
    } else if (usernameInput === 'user' && (passwordInput === 'user@fintech2026' || passwordInput === 'user')) {
      role = 'USER';
      userId = 'usr_analyst_02';
      email = 'analyst@fintech.bank';
    }

    if (!role) {
      this.logger.warn(`[AUTH FAILED] Đăng nhập thất bại với tài khoản: ${usernameInput}`);
      throw new UnauthorizedException('Tài khoản hoặc mật khẩu không chính xác.');
    }

    const jti = randomUUID();
    const payload = {
      sub: userId,
      username: usernameInput,
      role: role,
      email: email,
      jti,
    };

    // Token có thời hạn sống 2 giờ (7200 giây)
    const token = jwtLib.sign(payload, this.jwtSecret, { expiresIn: '2h' });

    this.logger.log(`[AUTH SUCCESS] Người dùng [${usernameInput}] (${role}) đăng nhập thành công. JTI: ${jti}`);
    return {
      token,
      user: {
        id: userId,
        username: usernameInput,
        role: role,
        email: email,
        permissions:
          role === 'ADMIN'
            ? ['READ_RATES', 'MANAGE_SECURITY', 'VIEW_AUDIT_LOGS', 'TOGGLE_SECURITY']
            : ['READ_RATES'],
      },
    };
  }

  async logout(token: string) {
    try {
      const decoded = jwtLib.decode(token) as any;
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
      const decoded = jwtLib.verify(token, this.jwtSecret) as any;
      if (decoded && decoded.jti) {
        const isBlacklisted = await this.redisService.isTokenBlacklisted(decoded.jti);
        if (isBlacklisted) {
          throw new UnauthorizedException('Phiên đăng nhập đã bị hủy (Token nằm trong Redis Blacklist).');
        }
      }
      return decoded;
    } catch (err: any) {
      throw new UnauthorizedException(err.message || 'Token không hợp lệ.');
    }
  }

  /**
   * Cập nhật thông tin tài khoản (Điểm thử nghiệm lỗ hổng BOLA / BFLA)
   */
  async updateProfile(currentUser: any, updateData: any, clientIp = 'unknown') {
    const targetUserId = updateData.user_id || currentUser.sub;
    const requestedRole = updateData.role;
    const enforce = SecurityGuard.getSecurityEnforced();

    // PHASE 1: VULNERABLE BASELINE (Không kiểm soát quyền sở hữu đối tượng và phân quyền chức năng)
    if (!enforce) {
      this.logger.warn(
        `[PHASE 1 - BOLA/BFLA EXPLOITED] Chấp nhận sửa đổi role trực tiếp từ client payload! User [${currentUser.username}] chuyển thành [${requestedRole || 'giữ nguyên'}].`,
      );
      return {
        success: true,
        message: 'Cập nhật thành công (Lỗ hổng BOLA/BFLA: Client tự cấp role cho chính mình).',
        user: { ...currentUser, role: requestedRole || currentUser.role },
      };
    }

    // PHASE 3: ACTIVE DEFENSE IN DEPTH (RBAC chặt chẽ + ghi nhật ký & cảnh báo SOC real-time)
    // 1. Kiểm tra BOLA: Người dùng thường không được sửa tài khoản người khác
    if (currentUser.role !== 'ADMIN' && targetUserId !== currentUser.sub) {
      const alert = {
        id: `alt_${Date.now()}_${Math.random().toString(36).substring(7)}`,
        type: 'BOLA_BFLA_ESCALATION' as const,
        severity: 'CRITICAL' as const,
        message: `PHÁT HIỆN TẤN CÔNG BOLA! Tài khoản [${currentUser.username}] (${currentUser.role}) cố sửa hồ sơ của [${targetUserId}].`,
        details: {
          attemptedUser: currentUser.username,
          userRole: currentUser.role,
          targetUserId,
          requestedRole: requestedRole || currentUser.role,
          path: '/api/auth/profile',
          clientIp,
        },
        timestamp: new Date().toISOString(),
      };
      await this.databaseService.saveAlert(alert);
      this.alertGateway.broadcastSecurityAlert(alert);
      void this.mailService.sendSecurityAlert(alert).catch(() => {});

      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden (BOLA Defense)',
        code: 'BOLA_CROSS_TENANT_VIOLATION',
        message: 'Bạn không có quyền sửa đổi thông tin của tài khoản người dùng khác.',
      });
    }

    // 2. Kiểm tra BFLA: Người dùng thường tuyệt đối không được tự nâng role
    if (requestedRole && requestedRole !== currentUser.role && currentUser.role !== 'ADMIN') {
      const alert = {
        id: `alt_${Date.now()}_${Math.random().toString(36).substring(7)}`,
        type: 'BOLA_BFLA_ESCALATION' as const,
        severity: 'CRITICAL' as const,
        message: `PHÁT HIỆN TẤN CÔNG BFLA LEO THANG ĐẶC QUYỀN! Tài khoản [${currentUser.username}] cố tự nâng quyền lên [${requestedRole}].`,
        details: {
          attemptedUser: currentUser.username,
          userRole: currentUser.role,
          targetUserId,
          requestedRole,
          path: '/api/auth/profile',
          clientIp,
        },
        timestamp: new Date().toISOString(),
      };
      await this.databaseService.saveAlert(alert);
      this.alertGateway.broadcastSecurityAlert(alert);
      void this.mailService.sendSecurityAlert(alert).catch(() => {});

      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden (BFLA Defense)',
        code: 'BFLA_UNAUTHORIZED_ROLE_ESCALATION',
        message: 'Bạn không có thẩm quyền thay đổi phân quyền (Role) của hệ thống.',
      });
    }

    return {
      success: true,
      message: 'Cập nhật hồ sơ thành công (Đã áp dụng kiểm soát phân quyền RBAC an toàn).',
      user: { ...currentUser, role: currentUser.role },
    };
  }
}
