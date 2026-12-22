import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from './roles.decorator.js';
import { AlertGateway } from '../gateway/alert.gateway.js';
import { DatabaseService } from '../database/database.service.js';
import { MailService } from '../mail/mail.service.js';
import { SecurityGuard } from './security.guard.js';

@Injectable()
export class RolesGuard implements CanActivate {
  private readonly logger = new Logger(RolesGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly alertGateway: AlertGateway,
    private readonly databaseService: DatabaseService,
    private readonly mailService: MailService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true; // Không yêu cầu role đặc thù
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;
    const enforce = SecurityGuard.getSecurityEnforced();

    // Nếu Phase 1 (Vulnerable Baseline): Không kiểm tra quyền nghiêm ngặt -> Cho phép BFLA/BOLA
    if (!enforce) {
      this.logger.warn(
        `[PHASE 1 - BFLA/BOLA VULNERABLE] Bỏ qua kiểm tra phân quyền RBAC cho endpoint [${request.method} ${request.url}].`,
      );
      return true;
    }

    // Phase 3 (Active Defense): Kiểm tra RBAC nghiêm ngặt
    if (!user || !user.role || !requiredRoles.includes(user.role.toUpperCase())) {
      const alert = {
        id: `alt_${Date.now()}_${Math.random().toString(36).substring(7)}`,
        type: 'BOLA_BFLA_ESCALATION' as const,
        severity: 'CRITICAL' as const,
        message: `PHÁT HIỆN TẤN CÔNG LEO THANG ĐẶC QUYỀN (BOLA / BFLA)! Người dùng không có quyền truy cập endpoint quản trị.`,
        details: {
          attemptedUser: user ? user.username : 'Anonymous/Unauthenticated',
          userRole: user ? user.role : 'None',
          requiredRoles,
          method: request.method,
          path: request.url,
          clientIp: request.ip,
        },
        timestamp: new Date().toISOString(),
      };

      await this.databaseService.saveAlert(alert);
      this.alertGateway.broadcastSecurityAlert(alert);
      void this.mailService.sendSecurityAlert(alert).catch(() => {});

      throw new HttpException(
        {
          statusCode: HttpStatus.FORBIDDEN,
          error: 'Forbidden Resource (BFLA/BOLA Blocked)',
          code: 'BOLA_BFLA_UNAUTHORIZED_ACCESS',
          message: `Truy cập bị từ chối: Yêu cầu quyền [${requiredRoles.join(', ')}].`,
        },
        HttpStatus.FORBIDDEN,
      );
    }

    return true;
  }
}
