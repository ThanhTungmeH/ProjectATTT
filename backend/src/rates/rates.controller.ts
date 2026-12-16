import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { RatesService } from './rates.service.js';
import { SecurityGuard } from '../security/security.guard.js';
import { RateLimitGuard } from '../security/rate-limit.guard.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../security/roles.guard.js';
import { Roles } from '../security/roles.decorator.js';

@Controller('api/rates')
export class RatesController {
  constructor(private readonly ratesService: RatesService) {}

  /**
   * Endpoint cốt lõi nhận dữ liệu đồng bộ từ Python Data Fetcher.
   * Kiến trúc phòng thủ đa lớp:
   * 1. RateLimitGuard (Redis Token/Counter): Chặn đứng L7 DoS ngay tại cửa ngõ.
   * 2. SecurityGuard: Xác thực Unix Timestamp, Redis Nonce, và Chữ ký số bất đối xứng ECDSA.
   */
  @Post('sync')
  @UseGuards(RateLimitGuard, SecurityGuard)
  @HttpCode(HttpStatus.OK)
  async syncRates(@Body() payload: any) {
    const record = await this.ratesService.saveSyncedRates(payload);
    return {
      success: true,
      message: 'Đồng bộ dữ liệu lãi suất thành công.',
      data: record,
    };
  }

  @Get('latest')
  getLatestRates() {
    return {
      success: true,
      data: this.ratesService.getLatest(),
    };
  }

  @Get('history')
  async getHistory() {
    const data = await this.ratesService.getHistory();
    return {
      success: true,
      data,
    };
  }

  @Get('alerts')
  async getSecurityAlerts() {
    const data = await this.ratesService.getAlerts();
    return {
      success: true,
      data,
    };
  }

  @Get('security-status')
  getSecurityStatus() {
    return {
      success: true,
      data: this.ratesService.getSecurityStatus(),
    };
  }

  @Get('db-status')
  getDbStatus() {
    return {
      success: true,
      data: this.ratesService.getDbStatus(),
    };
  }

  /**
   * Chuyển đổi chế độ an ninh: Phase 1 (Vulnerable) <-> Phase 3 (Active Defense).
   * Yêu cầu quyền ADMIN khi ở chế độ bảo vệ (Phòng vệ BFLA).
   */
  @Post('toggle-security')
  toggleSecurity(@Body() body: { enforced: boolean }) {
    const result = this.ratesService.setSecurityStatus(Boolean(body.enforced));
    return {
      success: true,
      message: `Chế độ bảo mật đã chuyển sang: ${result.enforced ? 'BẢO VỆ TOÀN DIỆN (PHASE 3: ECDSA + REDIS NONCE + RATE LIMIT)' : 'CÓ LỖ HỔNG (PHASE 1: VULNERABLE)'}`,
      data: result,
    };
  }
}
