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

@Controller('api/rates')
export class RatesController {
  constructor(private readonly ratesService: RatesService) {}

  /**
   * Endpoint cốt lõi nhận dữ liệu đồng bộ từ Python Data Fetcher.
   * Được bảo vệ bởi SecurityGuard (Kiểm tra Timestamp, Nonce, HMAC-SHA256).
   */
  @Post('sync')
  @UseGuards(SecurityGuard)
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

  @Post('toggle-security')
  toggleSecurity(@Body() body: { enforced: boolean }) {
    const result = this.ratesService.setSecurityStatus(Boolean(body.enforced));
    return {
      success: true,
      message: `Chế độ bảo mật đã chuyển sang: ${result.enforced ? 'BẢO VỆ TOÀN DIỆN (PHASE 3)' : 'CÓ LỖ HỔNG (PHASE 1)'}`,
      data: result,
    };
  }
}
