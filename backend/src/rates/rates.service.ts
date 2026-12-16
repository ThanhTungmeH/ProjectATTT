import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { AlertGateway } from '../gateway/alert.gateway.js';
import { SecurityGuard } from '../security/security.guard.js';
import { DatabaseService, SyncRecord, RateItem } from '../database/database.service.js';

export type { SyncRecord, RateItem };

@Injectable()
export class RatesService implements OnModuleInit {
  private readonly logger = new Logger(RatesService.name);
  private latestRates: SyncRecord | null = null;

  constructor(
    private readonly alertGateway: AlertGateway,
    private readonly databaseService: DatabaseService,
  ) {}

  async onModuleInit() {
    // Khởi tạo sẵn một bộ số liệu mẫu ban đầu nếu DB chưa có bản ghi nào
    const existing = await this.databaseService.getSyncHistory(1);
    if (existing.length > 0) {
      this.latestRates = existing[0];
    } else {
      this.latestRates = {
        id: 'init_record',
        syncedAt: new Date().toISOString(),
        source: 'State Bank of Vietnam (SBV) - Baseline',
        currency: 'VND',
        isTampered: false,
        rates: [
          { code: 'ON', term: 'Qua đêm (Overnight)', rate: 4.85, unit: '%/năm' },
          { code: '1W', term: '1 Tuần', rate: 5.10, unit: '%/năm' },
          { code: '2W', term: '2 Tuần', rate: 5.25, unit: '%/năm' },
          { code: '1M', term: '1 Tháng', rate: 5.45, unit: '%/năm' },
          { code: '3M', term: '3 Tháng', rate: 5.80, unit: '%/năm' },
          { code: '6M', term: '6 Tháng', rate: 6.20, unit: '%/năm' },
          { code: '9M', term: '9 Tháng', rate: 6.45, unit: '%/năm' },
          { code: '1Y', term: '1 Năm', rate: 6.80, unit: '%/năm' },
        ],
      };
      await this.databaseService.saveSyncRecord(this.latestRates);
    }
  }

  async saveSyncedRates(payload: any): Promise<SyncRecord> {
    // Nhận biết dữ liệu bị can thiệp bất thường (ví dụ lãi suất > 12%)
    let isTampered = false;
    if (payload.rates && Array.isArray(payload.rates)) {
      for (const item of payload.rates) {
        if (Number(item.rate) > 12.0) {
          isTampered = true;
          break;
        }
      }
    }

    const syncedAt =
      payload.timestamp_iso && !isNaN(Date.parse(payload.timestamp_iso))
        ? new Date(payload.timestamp_iso).toISOString()
        : new Date().toISOString();

    const record: SyncRecord = {
      id: `sync_${Date.now()}_${Math.random().toString(36).substring(7)}`,
      syncedAt,
      source: payload.source || 'State Bank of Vietnam (SBV)',
      currency: payload.currency || 'VND',
      rates: (payload.rates || []).map((r: any) => ({
        code: r.code,
        term: r.term,
        rate: Number(r.rate),
        volume: r.volume !== undefined ? Number(r.volume) : 0,
        unit: r.unit || '%/năm',
      })),
      isTampered,
    };

    this.latestRates = record;

    // Lưu bền vững vào cơ sở dữ liệu PostgreSQL
    await this.databaseService.saveSyncRecord(record);

    this.logger.log(
      `[DATABASE UPDATED] Đồng bộ ${record.rates.length} chỉ số lãi suất. Trạng thái dị thường: ${isTampered ? 'CÓ (TAMPERED!)' : 'BÌNH THƯỜNG'}`,
    );

    // Phát sự kiện tới Dashboard qua WebSocket
    this.alertGateway.broadcastRateUpdate(record);

    return record;
  }

  getLatest(): SyncRecord | null {
    return this.latestRates;
  }

  async getHistory(limit = 50): Promise<SyncRecord[]> {
    return this.databaseService.getSyncHistory(limit);
  }

  async addAlert(alert: any) {
    await this.databaseService.saveAlert(alert);
  }

  async getAlerts(limit = 100): Promise<any[]> {
    return this.databaseService.getAlerts(limit);
  }

  getSecurityStatus(): { enforced: boolean } {
    return { enforced: SecurityGuard.getSecurityEnforced() };
  }

  setSecurityStatus(status: boolean): { enforced: boolean } {
    SecurityGuard.setSecurityEnforced(status);
    this.logger.log(`[SECURITY MODE TOGGLED] Chế độ bảo mật chuyển sang: ${status ? 'BẬT (PHASE 3)' : 'TẮT (PHASE 1)'}`);
    return { enforced: status };
  }

  getDbStatus() {
    return this.databaseService.getDbStatus();
  }
}
