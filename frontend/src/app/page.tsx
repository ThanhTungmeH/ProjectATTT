'use client';

import React, { useState, useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  ShieldAlert,
  ShieldCheck,
  Activity,
  Lock,
  Unlock,
  Radio,
  RefreshCw,
  AlertOctagon,
  Key,
  Database,
  Clock,
  Layers,
  UserCheck,
  LogOut,
  Terminal,
  ExternalLink,
} from 'lucide-react';

interface RateItem {
  code: string;
  term: string;
  rate: number;
  unit: string;
}

interface SyncRecord {
  id: string;
  syncedAt: string;
  source: string;
  currency: string;
  rates: RateItem[];
  isTampered: boolean;
}

interface SecurityAlert {
  id: string;
  type: 'TAMPERING' | 'REPLAY_ATTACK' | 'TIMESTAMP_EXPIRED' | 'UNAUTHORIZED';
  severity: 'HIGH' | 'CRITICAL' | 'MEDIUM';
  message: string;
  details: any;
  timestamp: string;
}

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3001';

export default function DashboardPage() {
  const [latestRecord, setLatestRecord] = useState<SyncRecord | null>(null);
  const [history, setHistory] = useState<SyncRecord[]>([]);
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [isSecurityEnforced, setIsSecurityEnforced] = useState<boolean>(false);
  const [dbStatus, setDbStatus] = useState<{ isConnected: boolean; engine: string }>({ isConnected: false, engine: 'PostgreSQL 16' });
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [adminUser, setAdminUser] = useState<any>(null);
  const [loginModalOpen, setLoginModalOpen] = useState<boolean>(false);
  const [loginUsername, setLoginUsername] = useState<string>('admin');
  const [loginPassword, setLoginPassword] = useState<string>('admin@fintech2026');
  const [loginError, setLoginError] = useState<string>('');

  // Tải dữ liệu ban đầu từ Backend
  const fetchData = async () => {
    try {
      setIsLoading(true);
      const [ratesRes, histRes, alertsRes, secRes, dbRes] = await Promise.all([
        fetch(`${BACKEND_URL}/api/rates/latest`, { cache: 'no-store' }),
        fetch(`${BACKEND_URL}/api/rates/history`, { cache: 'no-store' }),
        fetch(`${BACKEND_URL}/api/rates/alerts`, { cache: 'no-store' }),
        fetch(`${BACKEND_URL}/api/rates/security-status`, { cache: 'no-store' }),
        fetch(`${BACKEND_URL}/api/rates/db-status`, { cache: 'no-store' }),
      ]);

      if (ratesRes.ok) {
        const d = await ratesRes.json();
        if (d.data) setLatestRecord(d.data);
      }
      if (histRes.ok) {
        const d = await histRes.json();
        if (d.data) setHistory(d.data);
      }
      if (alertsRes.ok) {
        const d = await alertsRes.json();
        if (d.data) setAlerts(d.data);
      }
      if (secRes.ok) {
        const d = await secRes.json();
        if (d.data) setIsSecurityEnforced(d.data.enforced);
      }
      if (dbRes.ok) {
        const d = await dbRes.json();
        if (d.data) setDbStatus(d.data);
      }
    } catch (err) {
      console.warn('Backend chưa sẵn sàng hoặc đang kết nối lại...', err);
    } finally {
      setIsLoading(false);
    }
  };

  // Kiểm tra phiên Admin qua cookie HttpOnly
  const checkAdminAuth = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/auth/me`, {
        credentials: 'include',
      });
      if (res.ok) {
        const d = await res.json();
        setAdminUser(d.user);
      } else {
        setAdminUser(null);
      }
    } catch {
      setAdminUser(null);
    }
  };

  // Khởi tạo WebSocket lắng nghe sự kiện từ NestJS
  useEffect(() => {
    fetchData();
    checkAdminAuth();

    const socket: Socket = io(BACKEND_URL, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });

    socket.on('connect', () => {
      setWsConnected(true);
    });

    socket.on('disconnect', () => {
      setWsConnected(false);
    });

    // Khi có gói tin đồng bộ mới
    socket.on('rate_updated', (record: SyncRecord) => {
      setLatestRecord(record);
      setHistory((prev) => [record, ...prev.slice(0, 20)]);
    });

    // Khi phát hiện tấn công
    socket.on('security_alert', (alert: SecurityAlert) => {
      setAlerts((prev) => [alert, ...prev]);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  // Bật/tắt chế độ bảo mật giữa Phase 1 và Phase 3
  const handleToggleSecurity = async () => {
    const nextState = !isSecurityEnforced;
    try {
      const res = await fetch(`${BACKEND_URL}/api/rates/toggle-security`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enforced: nextState }),
      });
      if (res.ok) {
        const d = await res.json();
        setIsSecurityEnforced(d.data.enforced);
      }
    } catch (err) {
      alert('Không thể đổi trạng thái bảo mật. Kiểm tra Backend!');
    }
  };

  // Xử lý Admin Đăng nhập
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await fetch(`${BACKEND_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username: loginUsername, password: loginPassword }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setAdminUser(data.user);
        setLoginModalOpen(false);
      } else {
        setLoginError(data.message || 'Đăng nhập không thành công');
      }
    } catch {
      setLoginError('Lỗi kết nối tới Backend Authentication.');
    }
  };

  // Xử lý Admin Đăng xuất (Thu hồi JWT qua Redis Blacklist)
  const handleLogout = async () => {
    try {
      await fetch(`${BACKEND_URL}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
      setAdminUser(null);
    } catch (e) {
      console.error(e);
    }
  };

  const isTampered = latestRecord?.isTampered || false;

  return (
    <div className="dashboard-container">
      {/* ======================================================== */}
      {/* TOP BAR / HEADER */}
      {/* ======================================================== */}
      <header
        className="glass-panel"
        style={{
          padding: '16px 24px',
          marginBottom: '24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: isSecurityEnforced
                ? 'linear-gradient(135deg, rgba(0,229,255,0.2) 0%, rgba(59,130,246,0.3) 100%)'
                : 'linear-gradient(135deg, rgba(244,63,94,0.2) 0%, rgba(245,158,11,0.3) 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: `1px solid ${isSecurityEnforced ? 'rgba(0,229,255,0.4)' : 'rgba(244,63,94,0.4)'}`,
            }}
          >
            {isSecurityEnforced ? (
              <ShieldCheck size={26} color="var(--accent-cyan)" />
            ) : (
              <ShieldAlert size={26} color="var(--accent-rose)" />
            )}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h1 style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                FINTECH SECURITY SOC
              </h1>
              <span className={`badge ${isSecurityEnforced ? 'badge-emerald' : 'badge-rose'}`}>
                {isSecurityEnforced ? 'Phase 3: Protected' : 'Phase 1: Vulnerable'}
              </span>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Đồng bộ Lãi suất Liên ngân hàng (SBV) & Lá chắn Phòng thủ MITM / Replay Attack
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          {/* WebSocket Status */}
          <div
            className="badge badge-cyan"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            title={wsConnected ? 'WebSocket kết nối ổn định' : 'Mất kết nối WebSocket'}
          >
            <span className={`status-dot ${wsConnected ? 'active' : 'danger'}`} />
            <Radio size={14} />
            <span>{wsConnected ? 'LIVE FEED' : 'OFFLINE'}</span>
          </div>

          {/* Toggle Security Mode Button */}
          <button
            onClick={handleToggleSecurity}
            className={`btn ${isSecurityEnforced ? 'btn-danger' : 'btn-primary'}`}
            style={{ fontWeight: 700 }}
          >
            {isSecurityEnforced ? (
              <>
                <Unlock size={16} /> Chuyển sang Phase 1 (Tắt Bảo Mật)
              </>
            ) : (
              <>
                <Lock size={16} /> Kích hoạt Phase 3 (Bật Lá Chắn HMAC)
              </>
            )}
          </button>

          {/* Refresh Data */}
          <button onClick={fetchData} className="btn btn-secondary" title="Tải lại số liệu">
            <RefreshCw size={15} />
          </button>

          {/* Admin Auth Status */}
          {adminUser ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="badge badge-emerald" style={{ gap: '6px' }}>
                <UserCheck size={14} /> {adminUser.username} ({adminUser.role})
              </span>
              <button
                onClick={handleLogout}
                className="btn btn-secondary"
                style={{ padding: '6px 10px' }}
                title="Đăng xuất (Đưa token vào Redis Blacklist)"
              >
                <LogOut size={14} />
              </button>
            </div>
          ) : (
            <button onClick={() => setLoginModalOpen(true)} className="btn btn-secondary">
              <Key size={15} /> Admin Login
            </button>
          )}
        </div>
      </header>

      {/* ======================================================== */}
      {/* METRICS OVERVIEW CARDS */}
      {/* ======================================================== */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        {/* Card 1: Security Threat Level */}
        <div
          className={`glass-panel ${isTampered ? 'glow-tampered' : 'glow-safe'}`}
          style={{ padding: '20px' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>TRẠNG THÁI TOÀN VẸN</span>
            <Activity size={18} color={isTampered ? 'var(--accent-rose)' : 'var(--accent-emerald)'} />
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: isTampered ? 'var(--accent-rose)' : 'var(--accent-emerald)' }}>
            {isTampered ? 'CẢNH BÁO: DỮ LIỆU BỊ SỬA ĐỔI' : 'AN TOÀN - CHUẨN XÁC'}
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
            {isTampered
              ? 'Lãi suất dị thường (>12%) đã vượt qua bộ lọc ở Phase 1.'
              : 'Dữ liệu không phát hiện dấu hiệu can thiệp trái phép.'}
          </p>
        </div>

        {/* Card 2: Defense In Depth Status */}
        <div className="glass-panel" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>CHỐT CHẶN BẢO MẬT</span>
            <Layers size={18} color="var(--accent-cyan)" />
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-primary)' }}>
            {isSecurityEnforced ? '3 LỚP HOẠT ĐỘNG' : 'CHƯA BẬT (0 LỚP)'}
          </div>
          <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
            <span className={`badge ${isSecurityEnforced ? 'badge-cyan' : 'badge-amber'}`} style={{ fontSize: '0.65rem' }}>
              HMAC-SHA256
            </span>
            <span className={`badge ${isSecurityEnforced ? 'badge-cyan' : 'badge-amber'}`} style={{ fontSize: '0.65rem' }}>
              Nonce (Redis)
            </span>
            <span className={`badge ${isSecurityEnforced ? 'badge-cyan' : 'badge-amber'}`} style={{ fontSize: '0.65rem' }}>
              Window 30s
            </span>
          </div>
        </div>

        {/* Card 3: Intercepted Attacks Counter */}
        <div className="glass-panel" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>ĐÒN TẤN CÔNG ĐÃ BẮT</span>
            <AlertOctagon size={18} color="var(--accent-amber)" />
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--accent-amber)' }}>
            {alerts.length} <span style={{ fontSize: '0.9rem', fontWeight: 500 }}>vụ việc</span>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
            {alerts.filter((a) => a.type === 'TAMPERING').length} Tampering •{' '}
            {alerts.filter((a) => a.type === 'REPLAY_ATTACK' || a.type === 'TIMESTAMP_EXPIRED').length} Replay Attack
          </p>
        </div>

        {/* Card 4: Database & Redis Store */}
        <div className="glass-panel" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>DATABASE & CACHE</span>
            <Database size={18} color="var(--accent-cyan)" />
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--accent-cyan)' }}>
            {dbStatus.isConnected ? 'POSTGRESQL 16' : 'HYBRID DB'}
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
            PostgreSQL (5432) • Redis (6379) {dbStatus.isConnected ? '• Bền vững' : '• Resilient Fallback'}
          </p>
        </div>
      </div>

      {/* ======================================================== */}
      {/* MAIN TWO-COLUMN DASHBOARD CONTENT */}
      {/* ======================================================== */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: '24px' }}>
        {/* LEFT COLUMN: INTERBANK YIELD CURVE & DATA RATES */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* Yield Curve Visualizer Card */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <div>
                <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>ĐƯỜNG CONG LÃI SUẤT LIÊN NGÂN HÀNG (VNIBOR)</h2>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  Nguồn: {latestRecord?.source || 'Ngân hàng Nhà nước Việt Nam'} | Cập nhật lúc:{' '}
                  {latestRecord ? new Date(latestRecord.syncedAt).toLocaleTimeString() : 'N/A'}
                </p>
              </div>
              {isTampered && (
                <span className="badge badge-rose" style={{ animation: 'pulse 1.5s infinite' }}>
                  <AlertOctagon size={13} /> SỐ LIỆU ĐÃ BỊ THAO TÚNG!
                </span>
              )}
            </div>

            {/* Custom SVG Bar Chart */}
            <div style={{ width: '100%', height: '220px', position: 'relative', marginTop: '10px' }}>
              <svg width="100%" height="100%" viewBox="0 0 600 200" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="barNormal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#00e5ff" stopOpacity="0.8" />
                    <stop offset="100%" stopColor="#0077ff" stopOpacity="0.2" />
                  </linearGradient>
                  <linearGradient id="barTampered" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.9" />
                    <stop offset="100%" stopColor="#9f1239" stopOpacity="0.3" />
                  </linearGradient>
                </defs>

                {/* Grid guidelines */}
                <line x1="0" y1="50" x2="600" y2="50" stroke="rgba(255,255,255,0.05)" strokeDasharray="4" />
                <line x1="0" y1="100" x2="600" y2="100" stroke="rgba(255,255,255,0.05)" strokeDasharray="4" />
                <line x1="0" y1="150" x2="600" y2="150" stroke="rgba(255,255,255,0.05)" strokeDasharray="4" />

                {latestRecord?.rates.map((item, idx) => {
                  const maxRate = 25; // Scale tối đa
                  const barHeight = Math.min(150, (item.rate / maxRate) * 150);
                  const x = 30 + idx * 70;
                  const y = 170 - barHeight;
                  const isItemTampered = item.rate > 10.0;

                  return (
                    <g key={item.code}>
                      <rect
                        x={x}
                        y={y}
                        width="38"
                        height={barHeight}
                        rx="6"
                        fill={isItemTampered ? 'url(#barTampered)' : 'url(#barNormal)'}
                        stroke={isItemTampered ? '#f43f5e' : '#00e5ff'}
                        strokeWidth="1.5"
                      />
                      <text
                        x={x + 19}
                        y={y - 8}
                        textAnchor="middle"
                        fill={isItemTampered ? '#f43f5e' : '#f8fafc'}
                        fontSize="11"
                        fontWeight="700"
                        fontFamily="var(--font-mono)"
                      >
                        {item.rate.toFixed(2)}%
                      </text>
                      <text
                        x={x + 19}
                        y="190"
                        textAnchor="middle"
                        fill="var(--text-muted)"
                        fontSize="11"
                        fontWeight="600"
                      >
                        {item.code}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Rates Table Details */}
            <div style={{ marginTop: '20px', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-muted)', textAlign: 'left' }}>
                    <th style={{ padding: '8px 10px' }}>MÃ</th>
                    <th style={{ padding: '8px 10px' }}>KỲ HẠN</th>
                    <th style={{ padding: '8px 10px' }}>MỨC LÃI SUẤT</th>
                    <th style={{ padding: '8px 10px' }}>ĐƠN VỊ</th>
                    <th style={{ padding: '8px 10px' }}>ĐÁNH GIÁ</th>
                  </tr>
                </thead>
                <tbody>
                  {latestRecord?.rates.map((r) => {
                    const anomalous = r.rate > 12.0;
                    return (
                      <tr
                        key={r.code}
                        style={{
                          borderBottom: '1px solid rgba(255,255,255,0.04)',
                          background: anomalous ? 'rgba(244,63,94,0.08)' : 'transparent',
                        }}
                      >
                        <td style={{ padding: '10px', fontWeight: 700 }} className="mono">
                          {r.code}
                        </td>
                        <td style={{ padding: '10px' }}>{r.term}</td>
                        <td
                          style={{
                            padding: '10px',
                            fontWeight: 700,
                            color: anomalous ? 'var(--accent-rose)' : 'var(--accent-cyan)',
                          }}
                          className="mono"
                        >
                          {r.rate.toFixed(2)}%
                        </td>
                        <td style={{ padding: '10px', color: 'var(--text-muted)' }}>{r.unit}</td>
                        <td style={{ padding: '10px' }}>
                          {anomalous ? (
                            <span className="badge badge-rose">Bị can thiệp (Tampered)</span>
                          ) : (
                            <span className="badge badge-emerald">Bình thường</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Synchronized History Table */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Clock size={16} color="var(--accent-cyan)" /> LỊCH SỬ CÁC GÓI TIN ĐỒNG BỘ GẦN NHẤT
            </h3>
            <div style={{ maxHeight: '220px', overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)', textAlign: 'left' }}>
                    <th style={{ padding: '6px 8px' }}>THỜI GIAN</th>
                    <th style={{ padding: '6px 8px' }}>MÃ GÓI</th>
                    <th style={{ padding: '6px 8px' }}>QUA ĐÊM (ON)</th>
                    <th style={{ padding: '6px 8px' }}>1 TUẦN (1W)</th>
                    <th style={{ padding: '6px 8px' }}>TRẠNG THÁI</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => {
                    const onRate = h.rates.find((x) => x.code === 'ON')?.rate ?? 0;
                    const w1Rate = h.rates.find((x) => x.code === '1W')?.rate ?? 0;
                    return (
                      <tr key={h.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                        <td style={{ padding: '8px' }} className="mono">
                          {new Date(h.syncedAt).toLocaleTimeString()}
                        </td>
                        <td style={{ padding: '8px', color: 'var(--text-muted)' }} className="mono">
                          {h.id.substring(0, 12)}...
                        </td>
                        <td style={{ padding: '8px', fontWeight: 600, color: onRate > 12 ? 'var(--accent-rose)' : 'inherit' }} className="mono">
                          {onRate.toFixed(2)}%
                        </td>
                        <td style={{ padding: '8px', fontWeight: 600, color: w1Rate > 12 ? 'var(--accent-rose)' : 'inherit' }} className="mono">
                          {w1Rate.toFixed(2)}%
                        </td>
                        <td style={{ padding: '8px' }}>
                          {h.isTampered ? (
                            <span className="badge badge-rose" style={{ fontSize: '0.65rem' }}>
                              Dị thường
                            </span>
                          ) : (
                            <span className="badge badge-emerald" style={{ fontSize: '0.65rem' }}>
                              Hợp lệ
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: ATTACK RADAR & CRYPTO BLUEPRINT */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* Real-time Attack Radar Feed */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Terminal size={18} color="var(--accent-rose)" />
                <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>RED TEAM ATTACK RADAR</h2>
              </div>
              <span className="badge badge-rose" style={{ fontSize: '0.7rem' }}>
                {alerts.length} ALERTS
              </span>
            </div>

            {alerts.length === 0 ? (
              <div
                style={{
                  padding: '36px 16px',
                  textAlign: 'center',
                  background: 'rgba(0,0,0,0.2)',
                  borderRadius: '12px',
                  border: '1px dashed var(--border-subtle)',
                }}
              >
                <ShieldCheck size={36} color="var(--accent-emerald)" style={{ margin: '0 auto 10px' }} />
                <p style={{ fontSize: '0.9rem', fontWeight: 600 }}>Chưa có cảnh báo tấn công nào.</p>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Chạy script <code>pentest/mitm_tamper.py</code> hoặc <code>replay_attack.py</code> để thử nghiệm.
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '420px', overflowY: 'auto' }}>
                {alerts.map((alt) => (
                  <div
                    key={alt.id}
                    style={{
                      background: 'rgba(244, 63, 94, 0.08)',
                      border: '1px solid rgba(244, 63, 94, 0.25)',
                      borderRadius: '10px',
                      padding: '14px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <span className="badge badge-rose" style={{ fontSize: '0.65rem' }}>
                        {alt.type}
                      </span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }} className="mono">
                        {new Date(alt.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <p style={{ fontSize: '0.85rem', fontWeight: 600, color: '#fda4af' }}>{alt.message}</p>
                    {alt.details && (
                      <div
                        className="mono"
                        style={{
                          marginTop: '8px',
                          padding: '8px',
                          background: 'rgba(0,0,0,0.4)',
                          borderRadius: '6px',
                          fontSize: '0.7rem',
                          color: 'var(--text-secondary)',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-all',
                        }}
                      >
                        {JSON.stringify(alt.details, null, 2)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Defense Blueprint Card */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Layers size={16} color="var(--accent-cyan)" /> NGUYÊN LÝ PHÒNG THỦ CHIỀU SÂU (BLUE TEAM)
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              <div style={{ padding: '10px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px', borderLeft: '3px solid var(--accent-cyan)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>1. Chống Thao Túng (HMAC-SHA256):</strong>
                <p style={{ marginTop: '2px' }}>
                  Gói tin được băm kèm khóa bí mật <code>SECRET_KEY</code>. Chỉ cần đổi 1 bit (ví dụ 4.85% thành 18.5%), chữ ký sẽ sai lệch hoàn toàn.
                </p>
              </div>

              <div style={{ padding: '10px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px', borderLeft: '3px solid var(--accent-emerald)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>2. Cửa Sổ Thời Gian (Unix Timestamp 30s):</strong>
                <p style={{ marginTop: '2px' }}>
                  Loại bỏ ngay các gói tin cũ bị hacker lưu lại và phát lại sau đó (|now - timestamp| &gt; 30s).
                </p>
              </div>

              <div style={{ padding: '10px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px', borderLeft: '3px solid var(--accent-amber)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>3. Số Ngẫu Nhiên Dùng 1 Lần (Nonce & Redis):</strong>
                <p style={{ marginTop: '2px' }}>
                  Lưu trữ Nonce vào Redis với cờ <code>NX</code> và <code>TTL=30s</code>. Phát lại gói tin trong cùng cửa sổ 30s sẽ bị Redis chặn đứng.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* ADMIN LOGIN MODAL */}
      {/* ======================================================== */}
      {loginModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.7)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '420px',
              padding: '28px',
              border: '1px solid var(--border-glow)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Lock size={20} color="var(--accent-cyan)" />
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>ĐĂNG NHẬP QUẢN TRỊ VIÊN</h3>
              </div>
              <button
                onClick={() => setLoginModalOpen(false)}
                className="btn btn-secondary"
                style={{ padding: '4px 8px', fontSize: '0.75rem' }}
              >
                ✕
              </button>
            </div>

            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '16px' }}>
              Phiên làm việc được bảo vệ bằng JWT lưu trong <strong>HttpOnly Secure Cookie</strong> (chống XSS) và cơ chế Logout sử dụng <strong>Redis Blacklist</strong>.
            </p>

            {loginError && (
              <div
                style={{
                  background: 'rgba(244,63,94,0.15)',
                  border: '1px solid rgba(244,63,94,0.3)',
                  padding: '10px',
                  borderRadius: '8px',
                  color: '#fda4af',
                  fontSize: '0.8rem',
                  marginBottom: '14px',
                }}
              >
                {loginError}
              </div>
            )}

            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '4px' }}>
                  TÊN ĐĂNG NHẬP
                </label>
                <input
                  type="text"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    background: 'rgba(0,0,0,0.5)',
                    border: '1px solid var(--border-subtle)',
                    color: '#fff',
                    outline: 'none',
                    fontFamily: 'var(--font-main)',
                  }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '4px' }}>
                  MẬT KHẨU
                </label>
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    background: 'rgba(0,0,0,0.5)',
                    border: '1px solid var(--border-subtle)',
                    color: '#fff',
                    outline: 'none',
                    fontFamily: 'var(--font-main)',
                  }}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setLoginModalOpen(false)}
                  className="btn btn-secondary"
                >
                  Hủy
                </button>
                <button type="submit" className="btn btn-primary">
                  Đăng Nhập An Toàn
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
