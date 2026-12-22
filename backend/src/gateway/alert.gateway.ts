import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';

export interface SecurityAlertPayload {
  id: string;
  type:
    | 'TAMPERING'
    | 'REPLAY_ATTACK'
    | 'TIMESTAMP_EXPIRED'
    | 'UNAUTHORIZED'
    | 'L7_DOS_ATTACK'
    | 'STORED_XSS_ATTEMPT'
    | 'BOLA_BFLA_ESCALATION';
  severity: 'HIGH' | 'CRITICAL' | 'MEDIUM';
  message: string;
  details: any;
  timestamp: string;
}

@WebSocketGateway({
  cors: {
    origin: true,
    credentials: true,
  },
})
export class AlertGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(AlertGateway.name);

  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    this.logger.log(`[WebSocket] Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`[WebSocket] Client disconnected: ${client.id}`);
  }

  /**
   * Phát tín hiệu cảnh báo an ninh thời gian thực tới tất cả client đang kết nối (Admin Dashboard)
   */
  broadcastSecurityAlert(alert: SecurityAlertPayload) {
    this.logger.warn(`[SECURITY ALERT BROADCAST] [${alert.type}] ${alert.message}`);
    if (this.server) {
      this.server.emit('security_alert', alert);
    }
  }

  /**
   * Phát thông báo cập nhật dữ liệu lãi suất mới
   */
  broadcastRateUpdate(data: any) {
    if (this.server) {
      this.server.emit('rates_updated', data);
    }
  }

  /**
   * Đồng bộ trạng thái bảo mật Phase 1 <-> Phase 3 real-time tới tất cả Dashboard
   */
  broadcastSecurityStatus(enforced: boolean) {
    if (this.server) {
      this.server.emit('security_status_changed', { enforced });
    }
  }
}
