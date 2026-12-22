import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { SecurityService } from './security.service.js';
import { AlertGateway } from '../gateway/alert.gateway.js';
import { DatabaseService } from '../database/database.service.js';
import { MailService } from '../mail/mail.service.js';
import { sanitizePayload } from './sanitize.util.js';

@Injectable()
export class SecurityGuard implements CanActivate {
  private readonly logger = new Logger(SecurityGuard.name);

  // Cho phép chuyển đổi động giữa Phase 1 (false) và Phase 3 (true)
  private static isSecurityEnforced = process.env.SECURITY_ENFORCED === 'true';

  constructor(
    private readonly securityService: SecurityService,
    private readonly alertGateway: AlertGateway,
    private readonly databaseService: DatabaseService,
    private readonly mailService: MailService,
  ) {}

  static setSecurityEnforced(status: boolean) {
    SecurityGuard.isSecurityEnforced = status;
  }

  static getSecurityEnforced(): boolean {
    return SecurityGuard.isSecurityEnforced;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const headers = request.headers;
    const body = request.body;

    // Kiểm tra cờ enforce từ Header hoặc biến trạng thái tĩnh
    const enforce =
      SecurityGuard.isSecurityEnforced ||
      headers['x-enforce-security'] === 'true';

    const timestampHeader = headers['x-timestamp'];
    const nonceHeader = headers['x-nonce'];
    const signatureHeader = headers['x-signature'];

    // ========================================================
    // GIAI ĐOẠN 1: HỆ THỐNG DỄ BỊ TỔN THƯƠNG (VULNERABLE BASELINE)
    // ========================================================
    if (!enforce) {
      this.logger.warn(
        `[PHASE 1 - VULNERABLE MODE] Đang nhận gói tin đồng bộ ở chế độ KHÔNG KIỂM TRA BẢO MẬT. Chấp nhận toàn bộ dữ liệu thô.`,
      );
      return true;
    }

    // ========================================================
    // GIAI ĐOẠN 3: LÁ CHẮN BẢO VỆ CHIỀU SÂU (BLUE TEAM DEFENSE)
    // ========================================================

    // Chốt chặn 0: Kiểm tra phát hiện Stored XSS trong Payload
    const rawBodyStr = JSON.stringify(body || {});
    if (/<script|javascript:|onerror=|onload=/i.test(rawBodyStr)) {
      const alert = {
        id: `alt_${Date.now()}_${Math.random().toString(36).substring(7)}`,
        type: 'STORED_XSS_ATTEMPT' as const,
        severity: 'CRITICAL' as const,
        message: `PHÁT HIỆN TẤN CÔNG STORED XSS! Payload chứa mã script độc hại cố tình tiêm nhiễm vào cơ sở dữ liệu / log.`,
        details: {
          clientIp: request.ip,
          snippet: rawBodyStr.substring(0, 180),
        },
        timestamp: new Date().toISOString(),
      };

      await this.databaseService.saveAlert(alert);
      this.alertGateway.broadcastSecurityAlert(alert);
      void this.mailService.sendSecurityAlert(alert).catch(() => {});

      // Tự động làm sạch dữ liệu trước khi xử lý tiếp
      request.body = sanitizePayload(body);
    }

    // Chốt chặn 1: Kiểm tra Timestamp (Cửa sổ 30 giây)
    const tsCheck = this.securityService.verifyTimestamp(timestampHeader, 30);
    if (!tsCheck.valid) {
      const alert = {
        id: `alt_${Date.now()}_${Math.random().toString(36).substring(7)}`,
        type: 'TIMESTAMP_EXPIRED' as const,
        severity: 'HIGH' as const,
        message: `Phát hiện gói tin quá hạn thời gian! ${tsCheck.reason}`,
        details: {
          providedTimestamp: timestampHeader,
          serverTimestamp: Math.floor(Date.now() / 1000),
          driftSeconds: tsCheck.driftSeconds,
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
          error: 'Security Gate Check Failed',
          code: 'TIMESTAMP_EXPIRED_OR_STALE',
          message: tsCheck.reason,
        },
        HttpStatus.FORBIDDEN,
      );
    }

    // Chốt chặn 2: Kiểm tra Nonce qua Redis (Chống Replay Attack)
    const nonceCheck = await this.securityService.verifyNonce(nonceHeader, 30);
    if (!nonceCheck.valid) {
      const alert = {
        id: `alt_${Date.now()}_${Math.random().toString(36).substring(7)}`,
        type: 'REPLAY_ATTACK' as const,
        severity: 'CRITICAL' as const,
        message: `TẤN CÔNG PHÁT LẠI (REPLAY ATTACK) BỊ PHÁT HIỆN! Nonce đã bị tái sử dụng.`,
        details: {
          reusedNonce: nonceHeader,
          timestamp: timestampHeader,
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
          error: 'Security Gate Check Failed',
          code: 'REPLAY_ATTACK_DETECTED',
          message: nonceCheck.reason,
        },
        HttpStatus.FORBIDDEN,
      );
    }

    // Chốt chặn 3: Kiểm tra Chữ ký số bất đối xứng ECDSA (Chống Data Tampering)
    if (!signatureHeader) {
      const alert = {
        id: `alt_${Date.now()}_${Math.random().toString(36).substring(7)}`,
        type: 'UNAUTHORIZED' as const,
        severity: 'HIGH' as const,
        message: 'Gói tin thiếu header chữ ký số x-signature!',
        details: { clientIp: request.ip },
        timestamp: new Date().toISOString(),
      };
      await this.databaseService.saveAlert(alert);
      this.alertGateway.broadcastSecurityAlert(alert);
      void this.mailService.sendSecurityAlert(alert).catch(() => {});

      throw new HttpException(
        {
          statusCode: HttpStatus.UNAUTHORIZED,
          error: 'Missing Signature',
          code: 'MISSING_SIGNATURE',
          message: 'Header x-signature là bắt buộc ở chế độ bảo mật (Phase 3).',
        },
        HttpStatus.UNAUTHORIZED,
      );
    }

    const canonicalBody = this.securityService.canonicalize(body);
    const sigCheck = this.securityService.verifyEcdsaSignature(
      signatureHeader,
      timestampHeader,
      nonceHeader,
      canonicalBody,
    );

    if (!sigCheck.valid) {
      const alert = {
        id: `alt_${Date.now()}_${Math.random().toString(36).substring(7)}`,
        type: 'TAMPERING' as const,
        severity: 'CRITICAL' as const,
        message: `TẤN CÔNG THAO TÚNG DỮ LIỆU (DATA TAMPERING / MITM) BỊ CHẶN ĐỨNG! Chữ ký số ECDSA không hợp lệ.`,
        details: {
          receivedSignature: signatureHeader,
          errorDetails: sigCheck.error,
          canonicalBodySnippet: canonicalBody.substring(0, 150) + '...',
          clientIp: request.ip,
        },
        timestamp: new Date().toISOString(),
      };

      await this.databaseService.saveAlert(alert);
      this.alertGateway.broadcastSecurityAlert(alert);
      void this.mailService.sendSecurityAlert(alert).catch(() => {});

      throw new HttpException(
        {
          statusCode: HttpStatus.UNAUTHORIZED,
          error: 'Security Gate Check Failed',
          code: 'ECDSA_SIGNATURE_MISMATCH',
          message: 'Dữ liệu đã bị can thiệp sửa đổi trên đường truyền (ECDSA Verification Failed).',
        },
        HttpStatus.UNAUTHORIZED,
      );
    }

    this.logger.log(`[SECURITY PASSED] Gói tin hợp lệ. Chữ ký ECDSA, Timestamp & Nonce đều đã được xác thực.`);
    return true;
  }
}
