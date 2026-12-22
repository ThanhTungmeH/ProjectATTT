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
    // Khởi tạo sẵn 13 ngày dữ liệu thật tháng 12/2026 từ SBV (01/12 -> 17/12) nếu DB chưa có
    const sbvDecemberSeeds: SyncRecord[] = [
      {
        id: 'sbv_2026_12_01',
        syncedAt: '2026-12-01T09:00:00+07:00',
        source: 'Ngân hàng Nhà nước Việt Nam (SBV) - 2026-12-01',
        currency: 'VND',
        isTampered: false,
        rates: [
          { code: 'ON', term: 'Qua đêm', rate: 4.80, volume: 835432, unit: '%/năm' },
          { code: '1W', term: '1 Tuần', rate: 4.89, volume: 3008, unit: '%/năm' },
          { code: '2W', term: '2 Tuần', rate: 5.19, volume: 4050, unit: '%/năm' },
          { code: '1M', term: '1 Tháng', rate: 6.72, volume: 6650, unit: '%/năm' },
          { code: '3M', term: '3 Tháng', rate: 8.51, volume: 1550, unit: '%/năm' },
          { code: '6M', term: '6 Tháng', rate: 6.60, volume: 731, unit: '%/năm' },
          { code: '9M', term: '9 Tháng', rate: 8.80, volume: 181, unit: '%/năm' },
        ],
      },
      {
        id: 'sbv_2026_12_02',
        syncedAt: '2026-12-02T09:00:00+07:00',
        source: 'Ngân hàng Nhà nước Việt Nam (SBV) - 2026-12-02',
        currency: 'VND',
        isTampered: false,
        rates: [
          { code: 'ON', term: 'Qua đêm', rate: 4.15, volume: 895420, unit: '%/năm' },
          { code: '1W', term: '1 Tuần', rate: 4.73, volume: 14500, unit: '%/năm' },
          { code: '2W', term: '2 Tuần', rate: 4.93, volume: 5230, unit: '%/năm' },
          { code: '1M', term: '1 Tháng', rate: 6.89, volume: 5372, unit: '%/năm' },
          { code: '3M', term: '3 Tháng', rate: 7.61, volume: 2783, unit: '%/năm' },
          { code: '6M', term: '6 Tháng', rate: 7.15, volume: 160, unit: '%/năm' },
          { code: '9M', term: '9 Tháng', rate: 7.85, volume: 590, unit: '%/năm' },
        ],
      },
      {
        id: 'sbv_2026_12_03',
        syncedAt: '2026-12-03T09:00:00+07:00',
        source: 'Ngân hàng Nhà nước Việt Nam (SBV) - 2026-12-03',
        currency: 'VND',
        isTampered: false,
        rates: [
          { code: 'ON', term: 'Qua đêm', rate: 5.24, volume: 823863, unit: '%/năm' },
          { code: '1W', term: '1 Tuần', rate: 5.16, volume: 9200, unit: '%/năm' },
          { code: '2W', term: '2 Tuần', rate: 5.67, volume: 12128, unit: '%/năm' },
          { code: '1M', term: '1 Tháng', rate: 6.61, volume: 9589, unit: '%/năm' },
          { code: '3M', term: '3 Tháng', rate: 7.80, volume: 5754, unit: '%/năm' },
          { code: '6M', term: '6 Tháng', rate: 7.58, volume: 180, unit: '%/năm' },
          { code: '9M', term: '9 Tháng', rate: 7.85, volume: 590, unit: '%/năm' },
        ],
      },
      {
        id: 'sbv_2026_12_04',
        syncedAt: '2026-12-04T09:00:00+07:00',
        source: 'Ngân hàng Nhà nước Việt Nam (SBV) - 2026-12-04',
        currency: 'VND',
        isTampered: false,
        rates: [
          { code: 'ON', term: 'Qua đêm', rate: 4.59, volume: 861245, unit: '%/năm' },
          { code: '1W', term: '1 Tuần', rate: 4.87, volume: 8270, unit: '%/năm' },
          { code: '2W', term: '2 Tuần', rate: 5.28, volume: 4110, unit: '%/năm' },
          { code: '1M', term: '1 Tháng', rate: 6.13, volume: 8180, unit: '%/năm' },
          { code: '3M', term: '3 Tháng', rate: 7.93, volume: 6778, unit: '%/năm' },
          { code: '6M', term: '6 Tháng', rate: 7.86, volume: 674, unit: '%/năm' },
          { code: '9M', term: '9 Tháng', rate: 8.80, volume: 411, unit: '%/năm' },
        ],
      },
      {
        id: 'sbv_2026_12_07',
        syncedAt: '2026-12-07T09:00:00+07:00',
        source: 'Ngân hàng Nhà nước Việt Nam (SBV) - 2026-12-07',
        currency: 'VND',
        isTampered: false,
        rates: [
          { code: 'ON', term: 'Qua đêm', rate: 4.05, volume: 867865, unit: '%/năm' },
          { code: '1W', term: '1 Tuần', rate: 4.40, volume: 7238, unit: '%/năm' },
          { code: '2W', term: '2 Tuần', rate: 4.82, volume: 7068, unit: '%/năm' },
          { code: '1M', term: '1 Tháng', rate: 7.10, volume: 12570, unit: '%/năm' },
          { code: '3M', term: '3 Tháng', rate: 7.40, volume: 10450, unit: '%/năm' },
          { code: '6M', term: '6 Tháng', rate: 8.27, volume: 205, unit: '%/năm' },
          { code: '9M', term: '9 Tháng', rate: 8.80, volume: 206, unit: '%/năm' },
        ],
      },
      {
        id: 'sbv_2026_12_08',
        syncedAt: '2026-12-08T09:00:00+07:00',
        source: 'Ngân hàng Nhà nước Việt Nam (SBV) - 2026-12-08',
        currency: 'VND',
        isTampered: false,
        rates: [
          { code: 'ON', term: 'Qua đêm', rate: 4.08, volume: 878804, unit: '%/năm' },
          { code: '1W', term: '1 Tuần', rate: 4.32, volume: 11950, unit: '%/năm' },
          { code: '2W', term: '2 Tuần', rate: 4.62, volume: 7186, unit: '%/năm' },
          { code: '1M', term: '1 Tháng', rate: 7.36, volume: 8080, unit: '%/năm' },
          { code: '3M', term: '3 Tháng', rate: 7.85, volume: 5400, unit: '%/năm' },
          { code: '6M', term: '6 Tháng', rate: 8.40, volume: 1000, unit: '%/năm' },
          { code: '9M', term: '9 Tháng', rate: 7.95, volume: 200, unit: '%/năm' },
        ],
      },
      {
        id: 'sbv_2026_12_09',
        syncedAt: '2026-12-09T09:00:00+07:00',
        source: 'Ngân hàng Nhà nước Việt Nam (SBV) - 2026-12-09',
        currency: 'VND',
        isTampered: false,
        rates: [
          { code: 'ON', term: 'Qua đêm', rate: 4.52, volume: 851647, unit: '%/năm' },
          { code: '1W', term: '1 Tuần', rate: 4.67, volume: 8863, unit: '%/năm' },
          { code: '2W', term: '2 Tuần', rate: 5.04, volume: 4370, unit: '%/năm' },
          { code: '1M', term: '1 Tháng', rate: 7.28, volume: 14782, unit: '%/năm' },
          { code: '3M', term: '3 Tháng', rate: 8.00, volume: 11805, unit: '%/năm' },
          { code: '6M', term: '6 Tháng', rate: 8.51, volume: 691, unit: '%/năm' },
          { code: '9M', term: '9 Tháng', rate: 7.95, volume: 200, unit: '%/năm' },
        ],
      },
      {
        id: 'sbv_2026_12_10',
        syncedAt: '2026-12-10T09:00:00+07:00',
        source: 'Ngân hàng Nhà nước Việt Nam (SBV) - 2026-12-10',
        currency: 'VND',
        isTampered: false,
        rates: [
          { code: 'ON', term: 'Qua đêm', rate: 4.63, volume: 862990, unit: '%/năm' },
          { code: '1W', term: '1 Tuần', rate: 4.83, volume: 7660, unit: '%/năm' },
          { code: '2W', term: '2 Tuần', rate: 4.96, volume: 8191, unit: '%/năm' },
          { code: '1M', term: '1 Tháng', rate: 7.65, volume: 27562, unit: '%/năm' },
          { code: '3M', term: '3 Tháng', rate: 7.76, volume: 7317, unit: '%/năm' },
          { code: '6M', term: '6 Tháng', rate: 8.25, volume: 159, unit: '%/năm' },
          { code: '9M', term: '9 Tháng', rate: 7.95, volume: 200, unit: '%/năm' },
        ],
      },
      {
        id: 'sbv_2026_12_11',
        syncedAt: '2026-12-11T09:00:00+07:00',
        source: 'Ngân hàng Nhà nước Việt Nam (SBV) - 2026-12-11',
        currency: 'VND',
        isTampered: false,
        rates: [
          { code: 'ON', term: 'Qua đêm', rate: 5.11, volume: 868190, unit: '%/năm' },
          { code: '1W', term: '1 Tuần', rate: 5.12, volume: 3880, unit: '%/năm' },
          { code: '2W', term: '2 Tuần', rate: 5.37, volume: 6536, unit: '%/năm' },
          { code: '1M', term: '1 Tháng', rate: 7.76, volume: 13689, unit: '%/năm' },
          { code: '3M', term: '3 Tháng', rate: 7.81, volume: 4245, unit: '%/năm' },
          { code: '6M', term: '6 Tháng', rate: 8.48, volume: 2859, unit: '%/năm' },
          { code: '9M', term: '9 Tháng', rate: 7.95, volume: 200, unit: '%/năm' },
        ],
      },
      {
        id: 'sbv_2026_12_14',
        syncedAt: '2026-12-14T09:00:00+07:00',
        source: 'Ngân hàng Nhà nước Việt Nam (SBV) - 2026-12-14',
        currency: 'VND',
        isTampered: false,
        rates: [
          { code: 'ON', term: 'Qua đêm', rate: 5.29, volume: 887765, unit: '%/năm' },
          { code: '1W', term: '1 Tuần', rate: 5.29, volume: 6410, unit: '%/năm' },
          { code: '2W', term: '2 Tuần', rate: 5.57, volume: 5520, unit: '%/năm' },
          { code: '1M', term: '1 Tháng', rate: 8.10, volume: 12216, unit: '%/năm' },
          { code: '3M', term: '3 Tháng', rate: 8.11, volume: 5907, unit: '%/năm' },
          { code: '6M', term: '6 Tháng', rate: 8.35, volume: 630, unit: '%/năm' },
          { code: '9M', term: '9 Tháng', rate: 7.95, volume: 200, unit: '%/năm' },
        ],
      },
      {
        id: 'sbv_2026_12_15',
        syncedAt: '2026-12-15T09:00:00+07:00',
        source: 'Ngân hàng Nhà nước Việt Nam (SBV) - 2026-12-15',
        currency: 'VND',
        isTampered: false,
        rates: [
          { code: 'ON', term: 'Qua đêm', rate: 4.34, volume: 849622, unit: '%/năm' },
          { code: '1W', term: '1 Tuần', rate: 4.76, volume: 7190, unit: '%/năm' },
          { code: '2W', term: '2 Tuần', rate: 5.25, volume: 5140, unit: '%/năm' },
          { code: '1M', term: '1 Tháng', rate: 8.36, volume: 6850, unit: '%/năm' },
          { code: '3M', term: '3 Tháng', rate: 8.36, volume: 7071, unit: '%/năm' },
          { code: '6M', term: '6 Tháng', rate: 8.13, volume: 1031, unit: '%/năm' },
          { code: '9M', term: '9 Tháng', rate: 7.95, volume: 200, unit: '%/năm' },
        ],
      },
      {
        id: 'sbv_2026_12_16',
        syncedAt: '2026-12-16T09:00:00+07:00',
        source: 'Ngân hàng Nhà nước Việt Nam (SBV) - 2026-12-16',
        currency: 'VND',
        isTampered: false,
        rates: [
          { code: 'ON', term: 'Qua đêm', rate: 3.43, volume: 859147, unit: '%/năm' },
          { code: '1W', term: '1 Tuần', rate: 4.16, volume: 9820, unit: '%/năm' },
          { code: '2W', term: '2 Tuần', rate: 6.04, volume: 1840, unit: '%/năm' },
          { code: '1M', term: '1 Tháng', rate: 7.62, volume: 6121, unit: '%/năm' },
          { code: '3M', term: '3 Tháng', rate: 8.24, volume: 7811, unit: '%/năm' },
          { code: '6M', term: '6 Tháng', rate: 8.62, volume: 4291, unit: '%/năm' },
          { code: '9M', term: '9 Tháng', rate: 8.80, volume: 205, unit: '%/năm' },
        ],
      },
      {
        id: 'sbv_2026_12_17',
        syncedAt: '2026-12-17T09:00:00+07:00',
        source: 'Ngân hàng Nhà nước Việt Nam (SBV) - 2026-12-17',
        currency: 'VND',
        isTampered: false,
        rates: [
          { code: 'ON', term: 'Qua đêm', rate: 2.16, volume: 842672, unit: '%/năm' },
          { code: '1W', term: '1 Tuần', rate: 3.05, volume: 11414, unit: '%/năm' },
          { code: '2W', term: '2 Tuần', rate: 3.35, volume: 600, unit: '%/năm' },
          { code: '1M', term: '1 Tháng', rate: 7.46, volume: 4410, unit: '%/năm' },
          { code: '3M', term: '3 Tháng', rate: 8.17, volume: 4572, unit: '%/năm' },
          { code: '6M', term: '6 Tháng', rate: 8.71, volume: 9005, unit: '%/năm' },
          { code: '9M', term: '9 Tháng', rate: 8.70, volume: 4154, unit: '%/năm' },
        ],
      },
    ];

    const existing = await this.databaseService.getSyncHistory(50);
    const existingIds = new Set(existing.map((r) => r.id));

    for (const seed of sbvDecemberSeeds) {
      if (!existingIds.has(seed.id)) {
        await this.databaseService.saveSyncRecord(seed);
      }
    }

    const updated = await this.databaseService.getSyncHistory(1);
    this.latestRates = updated[0] ?? sbvDecemberSeeds[sbvDecemberSeeds.length - 1];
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
    this.alertGateway.broadcastSecurityStatus(status);
    this.logger.log(`[SECURITY MODE TOGGLED] Chế độ bảo mật chuyển sang: ${status ? 'BẬT (PHASE 3)' : 'TẮT (PHASE 1)'}`);
    return { enforced: status };
  }

  getDbStatus() {
    return this.databaseService.getDbStatus();
  }
}
