import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import nodemailer, { Transporter } from 'nodemailer';
import * as fs from 'fs';
import * as path from 'path';

export interface SecurityAlertEmail {
  id: string;
  type: string;
  severity: string;
  message: string;
  details?: any;
  timestamp: string;
}

@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;

  private readonly host = process.env.SMTP_HOST || 'localhost';
  private readonly port = parseInt(process.env.SMTP_PORT || '1025', 10);
  private readonly user = process.env.SMTP_USER || '';
  private readonly pass = process.env.SMTP_PASS || '';
  private readonly adminEmail = process.env.ADMIN_EMAIL || 'admin@fintech.bank';
  private readonly fromEmail = process.env.SMTP_FROM || 'soc-alert@fintech.bank';

  onModuleInit() {
    this.initTransporter();
  }

  private initTransporter() {
    try {
      const config: any = {
        host: this.host,
        port: this.port,
        secure: this.port === 465,
        tls: {
          rejectUnauthorized: false,
        },
      };

      if (this.user && this.pass) {
        config.auth = {
          user: this.user,
          pass: this.pass,
        };
      }

      this.transporter = nodemailer.createTransport(config);
      this.logWithWatermark(
        'MAIL_INIT',
        `Đã khởi tạo Mail Transporter tới SMTP Server [${this.host}:${this.port}] -> Hộp thư đích: ${this.adminEmail}`,
      );
    } catch (err: any) {
      this.logWithWatermark('MAIL_INIT_ERR', `Lỗi khi kết nối Mail Transporter: ${err?.message}`);
    }
  }

  private logWithWatermark(tag: string, message: string) {
    const ts = new Date().toISOString();
    const line = `TELE: @knddqh [${ts}] [${tag}] ${message} TELE: @knddqh`;
    console.log(line);
    try {
      const logPath = path.resolve(process.cwd(), 'batch_progress.log');
      fs.appendFileSync(logPath, line + '\n', 'utf8');
    } catch {
      // Ignore disk write failure
    }
  }

  async sendSecurityAlert(alert: SecurityAlertEmail): Promise<boolean> {
    this.logWithWatermark(
      'MAIL_DISPATCH',
      `Chuẩn bị gửi thư điện tử cảnh báo an ninh khẩn cấp: [${alert.type}] - Mức độ: ${alert.severity}`,
    );

    if (!this.transporter) {
      this.initTransporter();
      if (!this.transporter) {
        this.logWithWatermark('MAIL_FAIL', 'Mail Transporter chưa sẵn sàng. Hủy gửi thư.');
        return false;
      }
    }

    const subject = `🚨 [FINTECH SOC ALERT] [${alert.severity}] Phát Hiện Sự Cố: ${alert.type}`;

    const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0b0f19; color: #e2e8f0; margin: 0; padding: 24px; }
        .card { background-color: #111827; border: 1px solid #1f2937; border-radius: 12px; padding: 24px; max-width: 650px; margin: 0 auto; box-shadow: 0 10px 25px rgba(0,0,0,0.5); }
        .header { border-bottom: 2px solid ${alert.severity === 'CRITICAL' ? '#f43f5e' : '#f59e0b'}; padding-bottom: 16px; margin-bottom: 20px; }
        .title { color: ${alert.severity === 'CRITICAL' ? '#f43f5e' : '#f59e0b'}; font-size: 20px; font-weight: 800; margin: 0; }
        .meta-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
        .meta-table td { padding: 8px 12px; border-bottom: 1px solid rgba(255,255,255,0.06); font-size: 14px; }
        .meta-label { color: #94a3b8; font-weight: 600; width: 140px; }
        .meta-value { color: #f8fafc; font-family: monospace; }
        .badge { display: inline-block; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 700; background: ${alert.severity === 'CRITICAL' ? 'rgba(244,63,94,0.2)' : 'rgba(245,158,11,0.2)'}; color: ${alert.severity === 'CRITICAL' ? '#fda4af' : '#fcd34d'}; }
        .code-box { background-color: #030712; border: 1px solid #1f2937; border-radius: 8px; padding: 14px; font-family: monospace; font-size: 12px; color: #38bdf8; overflow-x: auto; white-space: pre-wrap; }
        .footer { margin-top: 24px; padding-top: 16px; border-top: 1px solid #1f2937; font-size: 12px; color: #64748b; text-align: center; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="header">
          <h2 class="title">🚨 CẢNH BÁO AN NINH HỆ THỐNG FINTECH</h2>
          <p style="margin: 6px 0 0; color: #94a3b8; font-size: 13px;">Hệ thống phát hiện xâm nhập và tự động ngăn chặn (Active Defense)</p>
        </div>

        <table class="meta-table">
          <tr>
            <td class="meta-label">Loại Sự Cố:</td>
            <td class="meta-value"><span class="badge">${alert.type}</span></td>
          </tr>
          <tr>
            <td class="meta-label">Mức Độ:</td>
            <td class="meta-value" style="color: ${alert.severity === 'CRITICAL' ? '#f43f5e' : '#f59e0b'}; font-weight: bold;">${alert.severity}</td>
          </tr>
          <tr>
            <td class="meta-label">Thời Gian:</td>
            <td class="meta-value">${alert.timestamp}</td>
          </tr>
          <tr>
            <td class="meta-label">Thông Điệp:</td>
            <td style="color: #f1f5f9; font-weight: 500;">${alert.message}</td>
          </tr>
        </table>

        <div style="margin-top: 16px;">
          <strong style="color: #cbd5e1; font-size: 13px;">Chi Tiết Gói Tin & Nhật Ký Vi Phạm:</strong>
          <div class="code-box">${JSON.stringify(alert.details || {}, null, 2)}</div>
        </div>

        <div class="footer">
          <p style="margin: 0;">Dự án Nghiên cứu Rủi ro ATTT trong Đồng bộ Dữ liệu Fintech & Phòng vệ Toàn diện</p>
          <p style="margin: 4px 0 0; font-family: monospace; color: #475569;">TELE: @knddqh [AUTO-GENERATED SECURITY DISPATCH] TELE: @knddqh</p>
        </div>
      </div>
    </body>
    </html>
    `;

    try {
      const info = await this.transporter.sendMail({
        from: `"Fintech SOC Defense" <${this.fromEmail}>`,
        to: this.adminEmail,
        subject,
        html,
      });

      this.logWithWatermark(
        'MAIL_SUCCESS',
        `Đã gửi thành công thư cảnh báo tới [${this.adminEmail}] - Message ID: ${info.messageId}`,
      );
      return true;
    } catch (err: any) {
      this.logWithWatermark('MAIL_ERROR', `Lỗi khi gửi thư điện tử: ${err?.message}`);
      return false;
    }
  }
}
