import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import pg from 'pg';
const { Pool } = pg;

export interface RateItem {
  code: string;
  term: string;
  rate: number;
  volume?: number;
  unit: string;
}

export interface SyncRecord {
  id: string;
  syncedAt: string;
  source: string;
  currency: string;
  rates: RateItem[];
  isTampered: boolean;
}

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private pool: pg.Pool | null = null;
  private isConnected = false;

  // In-memory fallback nếu PostgreSQL chưa được bật
  private memoryHistory: SyncRecord[] = [];
  private memoryAlerts: any[] = [];

  async onModuleInit() {
    const host = process.env.DB_HOST || 'localhost';
    const port = parseInt(process.env.DB_PORT || '5432', 10);
    const user = process.env.DB_USER || 'postgres';
    const password = process.env.DB_PASSWORD || 'postgres';
    const database = process.env.DB_NAME || 'fintech_db';

    try {
      this.pool = new Pool({
        host,
        port,
        user,
        password,
        database,
        connectionTimeoutMillis: 3000,
        max: 10,
      });

      // Kiểm tra kết nối
      const client = await this.pool.connect();
      this.isConnected = true;
      this.logger.log(`[PostgreSQL] Đã kết nối thành công tới Database [${database}] tại ${host}:${port}`);
      client.release();

      // Khởi tạo các bảng cơ sở dữ liệu nếu chưa tồn tại
      await this.initTables();
    } catch (err: any) {
      this.isConnected = false;
      this.logger.warn(
        `[PostgreSQL Warning] Không thể kết nối tới PostgreSQL (${err.message}) -> Đang tự động chuyển sang In-Memory Fallback. Khởi chạy Docker bằng 'docker compose up -d' để lưu vĩnh viễn vào DB.`,
      );
    }
  }

  async onModuleDestroy() {
    if (this.pool && this.isConnected) {
      await this.pool.end();
    }
  }

  private async initTables() {
    if (!this.pool || !this.isConnected) return;

    const query = `
      CREATE TABLE IF NOT EXISTS sync_records (
        id VARCHAR(64) PRIMARY KEY,
        synced_at TIMESTAMP WITH TIME ZONE NOT NULL,
        source VARCHAR(255) NOT NULL,
        currency VARCHAR(16) NOT NULL,
        is_tampered BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS rate_items (
        id SERIAL PRIMARY KEY,
        sync_record_id VARCHAR(64) REFERENCES sync_records(id) ON DELETE CASCADE,
        code VARCHAR(16) NOT NULL,
        term VARCHAR(128) NOT NULL,
        rate NUMERIC(6, 2) NOT NULL,
        volume NUMERIC(14, 2) DEFAULT 0,
        unit VARCHAR(32) NOT NULL
      );

      ALTER TABLE rate_items ADD COLUMN IF NOT EXISTS volume NUMERIC(14, 2) DEFAULT 0;

      CREATE TABLE IF NOT EXISTS security_alerts (
        id VARCHAR(64) PRIMARY KEY,
        type VARCHAR(64) NOT NULL,
        severity VARCHAR(32) NOT NULL,
        message TEXT NOT NULL,
        details JSONB,
        timestamp TIMESTAMP WITH TIME ZONE NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `;

    try {
      await this.pool.query(query);
      this.logger.log(`[PostgreSQL] Đã khởi tạo schema bảng: sync_records, rate_items, security_alerts.`);
    } catch (err: any) {
      this.logger.error(`[PostgreSQL Error] Lỗi khi tạo bảng: ${err.message}`);
    }
  }

  /**
   * Lưu bản ghi đồng bộ và danh sách lãi suất vào PostgreSQL
   */
  async saveSyncRecord(record: SyncRecord): Promise<void> {
    if (this.isConnected && this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');

        // 1. Chèn vào sync_records
        await client.query(
          `INSERT INTO sync_records (id, synced_at, source, currency, is_tampered)
           VALUES ($1, $2, $3, $4, $5)`,
          [record.id, record.syncedAt, record.source, record.currency, record.isTampered],
        );

        // 2. Chèn từng chỉ số kỳ hạn vào rate_items
        for (const item of record.rates) {
          await client.query(
            `INSERT INTO rate_items (sync_record_id, code, term, rate, volume, unit)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [record.id, item.code, item.term, item.rate, item.volume ?? 0, item.unit],
          );
        }

        await client.query('COMMIT');
        return;
      } catch (err: any) {
        await client.query('ROLLBACK');
        this.logger.error(`[PostgreSQL Error] Lỗi khi lưu bản ghi: ${err.message}`);
      } finally {
        client.release();
      }
    }

    // In-Memory Fallback: giữ lại các bản ghi gần nhất + 1 bản ghi đại diện mỗi ngày lịch sử
    this.memoryHistory.unshift(record);
    if (this.memoryHistory.length > 80) {
      const recent = this.memoryHistory.slice(0, 50);
      const seenDays = new Set(recent.map((r) => r.syncedAt.slice(0, 10)));
      const olderByDay: SyncRecord[] = [];
      for (const r of this.memoryHistory.slice(50)) {
        const dayKey = r.syncedAt.slice(0, 10);
        if (!seenDays.has(dayKey)) {
          seenDays.add(dayKey);
          olderByDay.push(r);
        }
      }
      this.memoryHistory = [...recent, ...olderByDay];
    }
  }

  /**
   * Lấy lịch sử đồng bộ gần nhất
   */
  async getSyncHistory(limit = 50): Promise<SyncRecord[]> {
    if (this.isConnected && this.pool) {
      try {
        const res = await this.pool.query(
          `WITH latest_per_day AS (
             SELECT DISTINCT ON (DATE(synced_at AT TIME ZONE 'Asia/Ho_Chi_Minh'))
               id, synced_at, source, currency, is_tampered
             FROM sync_records
             ORDER BY DATE(synced_at AT TIME ZONE 'Asia/Ho_Chi_Minh') DESC, synced_at DESC
           ),
           recent_rows AS (
             SELECT id, synced_at, source, currency, is_tampered
             FROM sync_records
             ORDER BY synced_at DESC
             LIMIT $1
           )
           SELECT id, synced_at as "syncedAt", source, currency, is_tampered as "isTampered"
           FROM (
             SELECT * FROM latest_per_day
             UNION
             SELECT * FROM recent_rows
           ) combined
           ORDER BY synced_at DESC`,
          [limit],
        );

        const records: SyncRecord[] = [];
        for (const row of res.rows) {
          const itemsRes = await this.pool.query(
            `SELECT code, term, rate::float, COALESCE(volume, 0)::float as volume, unit
             FROM rate_items
             WHERE sync_record_id = $1
             ORDER BY id ASC`,
            [row.id],
          );
          records.push({
            id: row.id,
            syncedAt: row.syncedAt.toISOString ? row.syncedAt.toISOString() : row.syncedAt,
            source: row.source,
            currency: row.currency,
            isTampered: row.isTampered,
            rates: itemsRes.rows,
          });
        }
        return records;
      } catch (err: any) {
        this.logger.error(`[PostgreSQL Error] Lỗi khi đọc lịch sử: ${err.message}`);
      }
    }

    return this.memoryHistory;
  }

  /**
   * Lưu cảnh báo bảo mật tấn công vào PostgreSQL
   */
  async saveAlert(alert: any): Promise<void> {
    if (this.isConnected && this.pool) {
      try {
        await this.pool.query(
          `INSERT INTO security_alerts (id, type, severity, message, details, timestamp)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [alert.id, alert.type, alert.severity, alert.message, JSON.stringify(alert.details), alert.timestamp],
        );
        return;
      } catch (err: any) {
        this.logger.error(`[PostgreSQL Error] Lỗi khi lưu cảnh báo: ${err.message}`);
      }
    }

    this.memoryAlerts.unshift(alert);
    if (this.memoryAlerts.length > 100) this.memoryAlerts.pop();
  }

  /**
   * Lấy danh sách cảnh báo tấn công gần nhất
   */
  async getAlerts(limit = 100): Promise<any[]> {
    if (this.isConnected && this.pool) {
      try {
        const res = await this.pool.query(
          `SELECT id, type, severity, message, details, timestamp
           FROM security_alerts
           ORDER BY timestamp DESC
           LIMIT $1`,
          [limit],
        );
        return res.rows.map((r) => ({
          ...r,
          timestamp: r.timestamp.toISOString ? r.timestamp.toISOString() : r.timestamp,
        }));
      } catch (err: any) {
        this.logger.error(`[PostgreSQL Error] Lỗi khi đọc cảnh báo: ${err.message}`);
      }
    }

    return this.memoryAlerts;
  }

  getDbStatus(): { isConnected: boolean; engine: string } {
    return {
      isConnected: this.isConnected,
      engine: this.isConnected ? 'PostgreSQL 16' : 'In-Memory Resilient Fallback',
    };
  }
}
