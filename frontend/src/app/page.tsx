'use client';

import React, { useState, useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import InterbankChart from '../components/InterbankChart';
import { SBV_DECEMBER_2026_RECORDS } from '../data/sbvDecember2026';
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
  Zap,
  Code,
  Users,
  Cpu,
  Mail,
} from 'lucide-react';

interface RateItem {
  code: string;
  term: string;
  rate: number;
  volume?: number;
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

const FULL_TENORS: { code: string; term: string; fallbackRate: number }[] = [
  { code: 'ON', term: 'Qua đêm (Overnight)', fallbackRate: 4.85 },
  { code: '1W', term: '1 Tuần (1W)', fallbackRate: 5.05 },
  { code: '2W', term: '2 Tuần (2W)', fallbackRate: 5.35 },
  { code: '1M', term: '1 Tháng (1M)', fallbackRate: 6.75 },
  { code: '3M', term: '3 Tháng (3M)', fallbackRate: 7.95 },
  { code: '6M', term: '6 Tháng (6M)', fallbackRate: 7.45 },
  { code: '9M', term: '9 Tháng (9M)', fallbackRate: 8.35 },
  { code: '1Y', term: '1 Năm (1Y)', fallbackRate: 8.60 },
];

function getBackendUrl(): string {
  if (process.env.NEXT_PUBLIC_BACKEND_URL) {
    return process.env.NEXT_PUBLIC_BACKEND_URL;
  }
  if (typeof window !== 'undefined' && window.location.hostname) {
    return `${window.location.protocol}//${window.location.hostname}:3001`;
  }
  return 'http://localhost:3001';
}

export default function DashboardPage() {
  const [mounted, setMounted] = useState<boolean>(false);
  const [backendUrl, setBackendUrl] = useState<string>('http://localhost:3001');
  const [latestRecord, setLatestRecord] = useState<SyncRecord | null>(SBV_DECEMBER_2026_RECORDS[0]);
  const [history, setHistory] = useState<SyncRecord[]>(SBV_DECEMBER_2026_RECORDS);
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [isSecurityEnforced, setIsSecurityEnforced] = useState<boolean>(false);
  const [dbStatus, setDbStatus] = useState<{ isConnected: boolean; engine: string }>({
    isConnected: false,
    engine: 'PostgreSQL 16',
  });
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [adminUser, setAdminUser] = useState<any>(null);
  const [loginModalOpen, setLoginModalOpen] = useState<boolean>(false);
  const [loginUsername, setLoginUsername] = useState<string>('admin');
  const [loginPassword, setLoginPassword] = useState<string>('admin@fintech2026');
  const [loginError, setLoginError] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'RADAR' | 'PENTEST_GUIDE' | 'DEFENSE_LAYERS'>('RADAR');

  // Tải dữ liệu ban đầu từ Backend
  const fetchData = async (targetUrl = backendUrl) => {
    try {
      setIsLoading(true);
      const [ratesRes, histRes, alertsRes, secRes, dbRes] = await Promise.all([
        fetch(`${targetUrl}/api/rates/latest`, { cache: 'no-store' }),
        fetch(`${targetUrl}/api/rates/history`, { cache: 'no-store' }),
        fetch(`${targetUrl}/api/rates/alerts`, { cache: 'no-store' }),
        fetch(`${targetUrl}/api/rates/security-status`, { cache: 'no-store' }),
        fetch(`${targetUrl}/api/rates/db-status`, { cache: 'no-store' }),
      ]);

      if (ratesRes.ok) {
        const d = await ratesRes.json();
        if (d.data) setLatestRecord(d.data);
      }
      if (histRes.ok) {
        const d = await histRes.json();
        if (d.data && Array.isArray(d.data) && d.data.length > 0) {
          const existingIds = new Set(d.data.map((r: SyncRecord) => r.id));
          const merged = [
            ...d.data,
            ...SBV_DECEMBER_2026_RECORDS.filter((seed) => !existingIds.has(seed.id)),
          ];
          setHistory(merged);
        }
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
  const checkAdminAuth = async (targetUrl = backendUrl) => {
    try {
      const res = await fetch(`${targetUrl}/api/auth/me`, {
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
    setMounted(true);
    const activeUrl = getBackendUrl();
    setBackendUrl(activeUrl);
    fetchData(activeUrl);
    checkAdminAuth(activeUrl);

    const socket: Socket = io(activeUrl, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
    });

    socket.on('connect', () => {
      setWsConnected(true);
      // Đồng bộ lại nhật ký cảnh báo & trạng thái an ninh mỗi khi kết nối/kết nối lại
      fetch(`${activeUrl}/api/rates/alerts`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.data) setAlerts(d.data);
        })
        .catch(() => {});
      fetch(`${activeUrl}/api/rates/security-status`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.data) setIsSecurityEnforced(d.data.enforced);
        })
        .catch(() => {});
    });

    socket.on('disconnect', () => {
      setWsConnected(false);
    });

    socket.on('rates_updated', (record: SyncRecord) => {
      setLatestRecord(record);
      setHistory((prev) => {
        const next = [record, ...prev.filter((r) => r.id !== record.id)];
        if (next.length <= 60) return next;
        // Giữ 50 bản ghi realtime gần nhất + giữ lại 1 bản ghi đại diện cho mỗi ngày lịch sử cũ (01/12 -> 17/12)
        const recent = next.slice(0, 50);
        const seenDays = new Set(recent.map((r) => r.syncedAt.slice(0, 10)));
        const olderByDay: SyncRecord[] = [];
        for (const item of next.slice(50)) {
          const dayKey = item.syncedAt.slice(0, 10);
          if (!seenDays.has(dayKey)) {
            seenDays.add(dayKey);
            olderByDay.push(item);
          }
        }
        return [...recent, ...olderByDay];
      });
    });

    socket.on('security_alert', (alert: SecurityAlert) => {
      setAlerts((prev) => (prev.some((a) => a.id === alert.id) ? prev : [alert, ...prev]));
    });

    socket.on('security_status_changed', (payload: { enforced: boolean }) => {
      if (typeof payload?.enforced === 'boolean') {
        setIsSecurityEnforced(payload.enforced);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  // Bật/tắt chế độ bảo mật giữa Phase 1 và Phase 3
  const handleToggleSecurity = async () => {
    const nextState = !isSecurityEnforced;
    try {
      const res = await fetch(`${backendUrl}/api/rates/toggle-security`, {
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

  // Xử lý Đăng nhập
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await fetch(`${backendUrl}/api/auth/login`, {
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

  // Xử lý Đăng xuất
  const handleLogout = async () => {
    try {
      await fetch(`${backendUrl}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
      setAdminUser(null);
    } catch (e) {
      console.error(e);
    }
  };

  const isTampered = latestRecord?.isTampered || false;
  const isStandardUser = adminUser?.role === 'USER';
  const isAdminUser = adminUser?.role === 'ADMIN';

  // Chuẩn hóa bảng kỳ hạn đầy đủ (ON, 1W -> 9M, 1Y) có fallback từ lịch sử để luôn đủ số liệu khi demo
  const fullLatestRates = FULL_TENORS.map((t) => {
    const fromLatest = latestRecord?.rates.find((r) => r.code === t.code);
    if (fromLatest) return fromLatest;
    const fromHistory = history
      .flatMap((h) => h.rates)
      .find((r) => r.code === t.code);
    return (
      fromHistory || {
        code: t.code,
        term: t.term,
        rate: t.fallbackRate,
        unit: '%/năm',
      }
    );
  });

  // Lịch sử đầy đủ tất cả các kỳ hạn từ ON, 1W -> 9M, 1Y cho bảng đối chiếu demo
  const fullHistoryMatrix = React.useMemo(() => {
    const chrono = [...history].sort(
      (a, b) => new Date(a.syncedAt).getTime() - new Date(b.syncedAt).getTime(),
    );
    const carry: Record<string, number> = Object.fromEntries(
      FULL_TENORS.map((t) => [t.code, t.fallbackRate]),
    );
    return chrono
      .map((rec) => {
        const rowRates: Record<string, number> = {};
        for (const t of FULL_TENORS) {
          const found = rec.rates.find((r) => r.code === t.code);
          if (found) {
            rowRates[t.code] = Number(found.rate);
            carry[t.code] = Number(found.rate);
          } else {
            rowRates[t.code] = carry[t.code];
          }
        }
        return {
          ...rec,
          rowRates,
        };
      })
      .reverse();
  }, [history]);

  if (!mounted) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0b0f19',
          color: '#38bdf8',
          fontFamily: 'monospace',
          fontSize: '0.9rem',
          letterSpacing: '0.05em',
        }}
      >
        ⚡ ĐANG KHỞI TẠO FINTECH SOC MONITORING DASHBOARD...
      </div>
    );
  }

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
              width: '46px',
              height: '46px',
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
              <ShieldCheck size={28} color="var(--accent-cyan)" />
            ) : (
              <ShieldAlert size={28} color="var(--accent-rose)" />
            )}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h1 style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
                FINTECH SECURITY SOC RADAR
              </h1>
              <span className={`badge ${isSecurityEnforced ? 'badge-emerald' : 'badge-rose'}`}>
                {isSecurityEnforced
                  ? 'Phase 3: Active Defense (ECDSA + Nonce + Rate Limit)'
                  : 'Phase 1: Vulnerable Baseline'}
              </span>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Đồng bộ Lãi suất Liên ngân hàng (SBV) & Lá chắn Phòng vệ Chủ động Chiều sâu (Active Defense in Depth)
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
            <span>{wsConnected ? 'SOC LIVE' : 'OFFLINE'}</span>
          </div>

          {/* Toggle Security Mode Button (Chỉ mở khi đã đăng nhập ADMIN) */}
          {!isAdminUser ? (
            <button
              onClick={() => {
                setLoginUsername('admin');
                setLoginPassword('admin@fintech2026');
                setLoginModalOpen(true);
              }}
              className="btn btn-secondary"
              style={{ fontWeight: 600, opacity: 0.85, borderColor: 'rgba(245, 158, 11, 0.45)', color: '#fbbf24' }}
              title={
                isStandardUser
                  ? 'Tài khoản USER không có quyền TOGGLE_SECURITY. Bấm để đổi sang ADMIN.'
                  : 'Cần đăng nhập tài khoản ADMIN để bật/tắt lá chắn bảo mật.'
              }
            >
              <Lock size={16} /> {isStandardUser ? 'Bật/Tắt Lá Chắn (Chỉ ADMIN)' : 'Đăng nhập ADMIN để Bật/Tắt Lá Chắn'}
            </button>
          ) : (
            <button
              onClick={handleToggleSecurity}
              className={`btn ${isSecurityEnforced ? 'btn-danger' : 'btn-primary'}`}
              style={{ fontWeight: 700 }}
            >
              {isSecurityEnforced ? (
                <>
                  <Unlock size={16} /> Chuyển sang Phase 1 (Mở Lỗ Hổng)
                </>
              ) : (
                <>
                  <Lock size={16} /> Kích hoạt Phase 3 (Bật Lá Chắn ECDSA)
                </>
              )}
            </button>
          )}

          {/* Refresh Data */}
          <button onClick={() => fetchData()} className="btn btn-secondary" title="Tải lại số liệu">
            <RefreshCw size={15} />
          </button>

          {/* Webmail Inbox Link (Mailpit) - Chỉ hiện khi đã đăng nhập ADMIN */}
          {isAdminUser && (
            <a
              href={backendUrl.replace(':3001', ':8025')}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', textDecoration: 'none' }}
              title={`Mở hòm thư Webmail giám sát an ninh (Mailpit: ${backendUrl.replace(':3001', ':8025')})`}
            >
              <Mail size={15} color="var(--accent-cyan)" /> Hòm Thư SOC
            </a>
          )}

          {/* Auth Status */}
          {adminUser ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span
                className={`badge ${isAdminUser ? 'badge-emerald' : 'badge-amber'}`}
                style={{ gap: '6px' }}
              >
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
              <Key size={15} /> Đăng nhập (Admin / User)
            </button>
          )}
        </div>
      </header>

      {/* ======================================================== */}
      {/* 4 OVERVIEW METRIC CARDS */}
      {/* ======================================================== */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        {/* Card 1: Data Integrity */}
        <div
          className={`glass-panel ${isTampered ? 'glow-tampered' : 'glow-safe'}`}
          style={{ padding: '20px' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>TOÀN VẸN DỮ LIỆU</span>
            <Activity size={18} color={isTampered ? 'var(--accent-rose)' : 'var(--accent-emerald)'} />
          </div>
          <div
            style={{
              fontSize: '1.4rem',
              fontWeight: 800,
              color: isTampered ? 'var(--accent-rose)' : 'var(--accent-emerald)',
            }}
          >
            {isTampered ? 'DỮ LIỆU BỊ SỬA ĐỔI' : 'AN TOÀN - CHUẨN XÁC'}
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
            {isTampered
              ? 'Lãi suất dị thường (>15%) đã ghi đè DB ở Phase 1.'
              : 'Xác thực chữ ký số ECDSA hợp lệ, không bị can thiệp.'}
          </p>
        </div>

        {/* Card 2: 5 Active Defense Layers */}
        <div className="glass-panel" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>LÁ CHẮN AN NINH</span>
            <Layers size={18} color="var(--accent-cyan)" />
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-primary)' }}>
            {isSecurityEnforced ? '5 LỚP PHÒNG THỦ' : '0 LỚP (VULNERABLE)'}
          </div>
          <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
            <span className={`badge ${isSecurityEnforced ? 'badge-cyan' : 'badge-amber'}`} style={{ fontSize: '0.65rem' }}>
              ECDSA (P-256)
            </span>
            <span className={`badge ${isSecurityEnforced ? 'badge-cyan' : 'badge-amber'}`} style={{ fontSize: '0.65rem' }}>
              Redis Nonce
            </span>
            <span className={`badge ${isSecurityEnforced ? 'badge-cyan' : 'badge-amber'}`} style={{ fontSize: '0.65rem' }}>
              Rate Limit
            </span>
            <span className={`badge ${isSecurityEnforced ? 'badge-cyan' : 'badge-amber'}`} style={{ fontSize: '0.65rem' }}>
              XSS Sanitize
            </span>
            <span className={`badge ${isSecurityEnforced ? 'badge-cyan' : 'badge-amber'}`} style={{ fontSize: '0.65rem' }}>
              RBAC Guard
            </span>
          </div>
        </div>

        {/* Card 3: Intercepted Attacks Counter */}
        <div className="glass-panel" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>TỔNG CẢNH BÁO TẤN CÔNG</span>
            <AlertOctagon size={18} color="var(--accent-amber)" />
          </div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--accent-amber)' }}>
            {alerts.length} <span style={{ fontSize: '0.9rem', fontWeight: 500 }}>sự cố</span>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
            {alerts.filter((a) => a.type === 'TAMPERING').length} Tampering •{' '}
            {alerts.filter((a) => a.type === 'REPLAY_ATTACK' || a.type === 'TIMESTAMP_EXPIRED').length} Replay •{' '}
            {alerts.filter((a) => a.type === 'L7_DOS_ATTACK').length} DoS •{' '}
            {alerts.filter((a) => a.type === 'STORED_XSS_ATTEMPT').length} XSS •{' '}
            {alerts.filter((a) => a.type === 'BOLA_BFLA_ESCALATION').length} BOLA
          </p>
        </div>

        {/* Card 4: Database & Redis Container */}
        <div className="glass-panel" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>HẠ TẦNG DOCKER</span>
            <Database size={18} color="var(--accent-cyan)" />
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--accent-cyan)' }}>
            {dbStatus.isConnected ? 'POSTGRES 16 DOCKER' : 'POSTGRES RESILIENT'}
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
            PostgreSQL: 5432 • Redis: 6379 • Mailpit: 1025/8025 (Healthy)
          </p>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 5-LAYER DEFENSE RADAR STATUS BAR */}
      {/* ======================================================== */}
      <div
        className="glass-panel"
        style={{
          padding: '16px 20px',
          marginBottom: '24px',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Zap size={18} color="var(--accent-cyan)" />
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>1. Data Tampering</div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>ECDSA (P-256) Fail-Secure</div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Clock size={18} color="var(--accent-cyan)" />
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>2. Replay Attack</div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Timestamp 30s + Nonce Redis</div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Cpu size={18} color="var(--accent-cyan)" />
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>3. L7 DoS Attack</div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Redis Rate Limiter (RAM-speed)</div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Code size={18} color="var(--accent-cyan)" />
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>4. Stored XSS</div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Sanitization + CSP + HttpOnly</div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Users size={18} color="var(--accent-cyan)" />
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>5. BOLA / BFLA</div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>NestJS RBAC RolesGuard</div>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* MAIN TWO-COLUMN DASHBOARD CONTENT */}
      {/* ======================================================== */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: '24px' }}>
        {/* LEFT COLUMN: INTERBANK YIELD CURVE & DATA RATES */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* Biểu đồ Lãi suất & Doanh số Liên ngân hàng */}
          <InterbankChart
            history={history}
            latestRecord={latestRecord}
            isTampered={isTampered}
          />

          {/* Bảng chi tiết lãi suất kỳ hạn */}
          <div className="glass-panel" style={{ padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <h3 style={{ fontSize: '0.95rem', fontWeight: 700 }}>BẢNG CHI TIẾT LÃI SUẤT VNIBOR HIỆN TẠI</h3>
              <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                Kênh: PRIMARY_WIFI / BACKUP_4G
              </span>
            </div>

            {/* Rates Table Details */}
            <div style={{ marginTop: '8px', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr
                    style={{
                      borderBottom: '1px solid var(--border-subtle)',
                      color: 'var(--text-muted)',
                      textAlign: 'left',
                    }}
                  >
                    <th style={{ padding: '8px 10px' }}>MÃ</th>
                    <th style={{ padding: '8px 10px' }}>KỲ HẠN</th>
                    <th style={{ padding: '8px 10px' }}>MỨC LÃI SUẤT</th>
                    <th style={{ padding: '8px 10px' }}>ĐƠN VỊ</th>
                    <th style={{ padding: '8px 10px' }}>TRẠNG THÁI</th>
                  </tr>
                </thead>
                <tbody>
                  {fullLatestRates.map((r) => {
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
                            <span className="badge badge-emerald">Hợp lệ</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Full Tenor Data Matrix Table (1W -> 9M) for Demo */}
          <div className="glass-panel" style={{ padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <h3
                style={{
                  fontSize: '0.95rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  margin: 0,
                }}
              >
                <Database size={16} color="var(--accent-cyan)" /> BẢNG DỮ LIỆU LÃI SUẤT ĐẦY ĐỦ (1W → 9M)
              </h3>
              <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                Đơn vị: %/năm · {fullHistoryMatrix.length} bản ghi gần nhất
              </span>
            </div>
            <div style={{ maxHeight: '280px', overflow: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', minWidth: '640px' }}>
                <thead>
                  <tr
                    style={{
                      color: 'var(--text-muted)',
                      borderBottom: '1px solid var(--border-subtle)',
                      textAlign: 'right',
                      position: 'sticky',
                      top: 0,
                      background: 'rgba(13, 18, 30, 0.96)',
                      zIndex: 2,
                    }}
                  >
                    <th style={{ padding: '8px', textAlign: 'left' }}>NGÀY / GIỜ</th>
                    <th style={{ padding: '8px' }}>ON</th>
                    <th style={{ padding: '8px' }}>1W</th>
                    <th style={{ padding: '8px' }}>2W</th>
                    <th style={{ padding: '8px' }}>1M</th>
                    <th style={{ padding: '8px' }}>3M</th>
                    <th style={{ padding: '8px' }}>6M</th>
                    <th style={{ padding: '8px' }}>9M</th>
                    <th style={{ padding: '8px' }}>1Y</th>
                    <th style={{ padding: '8px', textAlign: 'center' }}>TRẠNG THÁI</th>
                  </tr>
                </thead>
                <tbody>
                  {fullHistoryMatrix.map((row) => (
                    <tr
                      key={`matrix_${row.id}`}
                      style={{
                        borderBottom: '1px solid rgba(255,255,255,0.04)',
                        background: row.isTampered ? 'rgba(244,63,94,0.08)' : 'transparent',
                      }}
                    >
                      <td style={{ padding: '7px 8px', textAlign: 'left', whiteSpace: 'nowrap' }} className="mono">
                        {new Date(row.syncedAt).toLocaleString('vi-VN', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </td>
                      {FULL_TENORS.map((t) => {
                        const val = row.rowRates[t.code] ?? t.fallbackRate;
                        const bad = val > 12;
                        return (
                          <td
                            key={`cell_${row.id}_${t.code}`}
                            className="mono"
                            style={{
                              padding: '7px 8px',
                              textAlign: 'right',
                              fontWeight: bad ? 700 : 500,
                              color: bad ? 'var(--accent-rose)' : t.code === 'ON' ? 'var(--accent-cyan)' : '#e2e8f0',
                            }}
                          >
                            {val.toFixed(2)}%
                          </td>
                        );
                      })}
                      <td style={{ padding: '7px 8px', textAlign: 'center' }}>
                        {row.isTampered ? (
                          <span className="badge badge-rose" style={{ fontSize: '0.65rem' }}>
                            Bị sửa
                          </span>
                        ) : (
                          <span className="badge badge-emerald" style={{ fontSize: '0.65rem' }}>
                            Chuẩn
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Synchronized History Table */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h3
              style={{
                fontSize: '1rem',
                fontWeight: 700,
                marginBottom: '14px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Clock size={16} color="var(--accent-cyan)" /> LỊCH SỬ CÁC GÓI TIN ĐỒNG BỘ GẦN NHẤT
            </h3>
            <div style={{ maxHeight: '220px', overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr
                    style={{
                      color: 'var(--text-muted)',
                      borderBottom: '1px solid var(--border-subtle)',
                      textAlign: 'left',
                    }}
                  >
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
                        <td
                          style={{
                            padding: '8px',
                            fontWeight: 600,
                            color: onRate > 12 ? 'var(--accent-rose)' : 'inherit',
                          }}
                          className="mono"
                        >
                          {onRate.toFixed(2)}%
                        </td>
                        <td
                          style={{
                            padding: '8px',
                            fontWeight: 600,
                            color: w1Rate > 12 ? 'var(--accent-rose)' : 'inherit',
                          }}
                          className="mono"
                        >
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

        {/* RIGHT COLUMN: ATTACK RADAR & SOC MONITORING (CHỈ MỞ KHI ĐÃ ĐĂNG NHẬP ADMIN) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {!isAdminUser ? (
            <div
              className="glass-panel"
              style={{
                padding: '28px 24px',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                background: 'linear-gradient(180deg, rgba(245, 158, 11, 0.06) 0%, rgba(13, 18, 30, 0.96) 100%)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '10px',
                    background: 'rgba(245, 158, 11, 0.14)',
                    border: '1px solid rgba(245, 158, 11, 0.4)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Lock size={22} color="#fbbf24" />
                </div>
                <div>
                  <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fde68a', margin: 0 }}>
                    {isStandardUser
                      ? 'GIAO DIỆN CHUYÊN VIÊN PHÂN TÍCH (USER)'
                      : 'KHU VỰC QUẢN TRỊ SOC (YÊU CẦU ĐĂNG NHẬP)'}
                  </h2>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {isStandardUser ? (
                      <>
                        Quyền hiện tại: <code style={{ color: '#fbbf24' }}>READ_RATES</code> (Chỉ xem lãi suất)
                      </>
                    ) : (
                      <>
                        Trạng thái: <code style={{ color: '#fbbf24' }}>CHƯA ĐĂNG NHẬP (GUEST)</code> · Chỉ xem dữ liệu công khai
                      </>
                    )}
                  </p>
                </div>
              </div>

              {isStandardUser && adminUser && (
                <div
                  style={{
                    background: 'rgba(0, 0, 0, 0.35)',
                    borderRadius: '10px',
                    padding: '16px',
                    border: '1px solid rgba(255, 255, 255, 0.06)',
                    marginBottom: '16px',
                    fontSize: '0.82rem',
                    lineHeight: 1.6,
                    color: 'var(--text-secondary)',
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#f8fafc', marginBottom: '8px' }}>
                    Thông tin tài khoản đang đăng nhập:
                  </div>
                  <div>• Username: <span className="mono" style={{ color: '#38bdf8' }}>{adminUser.username}</span></div>
                  <div>• Email: <span className="mono">{adminUser.email}</span></div>
                  <div>• Role: <span className="badge badge-amber" style={{ fontSize: '0.68rem' }}>USER</span></div>
                </div>
              )}

              <div
                style={{
                  background: 'rgba(244, 63, 94, 0.08)',
                  border: '1px solid rgba(244, 63, 94, 0.25)',
                  borderRadius: '10px',
                  padding: '16px',
                  fontSize: '0.8rem',
                  lineHeight: 1.6,
                  color: '#fda4af',
                  marginBottom: '18px',
                }}
              >
                <strong>Khu vực được bảo vệ bởi RBAC (RolesGuard):</strong>
                <br />
                {isStandardUser ? (
                  <>
                    Tài khoản <code>USER</code> bị khóa quyền truy cập <strong>Attack Radar (Nhật ký tấn công)</strong>,{' '}
                    <strong>Hòm Thư SOC (Mailpit)</strong> và nút <strong>Bật/Tắt Lá chắn bảo mật</strong>.
                    <br />
                    Nếu Hacker dùng tài khoản này sửa payload thành <code>role: &quot;ADMIN&quot;</code> (kịch bản BOLA/BFLA), hệ thống ở Phase 3 sẽ chặn đứng với mã <code>403 Forbidden</code>.
                  </>
                ) : (
                  <>
                    Khi chưa đăng nhập, bạn chỉ có thể xem biểu đồ &amp; bảng lãi suất liên ngân hàng ở cột bên trái.
                    <br />
                    Vui lòng đăng nhập tài khoản <code>ADMIN</code> để mở khóa <strong>Attack Radar</strong>,{' '}
                    <strong>Hòm Thư SOC</strong> và công tắc chuyển đổi <strong>Phase 1 ↔ Phase 3</strong>.
                  </>
                )}
              </div>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  onClick={() => {
                    setLoginUsername('admin');
                    setLoginPassword('admin@fintech2026');
                    setLoginModalOpen(true);
                  }}
                  className="btn btn-primary"
                  style={{ fontSize: '0.8rem' }}
                >
                  <Key size={14} /> {isStandardUser ? 'Đổi sang tài khoản ADMIN' : 'Đăng nhập ADMIN'}
                </button>
                {!isStandardUser ? (
                  <button
                    onClick={() => {
                      setLoginUsername('user');
                      setLoginPassword('user@fintech2026');
                      setLoginModalOpen(true);
                    }}
                    className="btn btn-secondary"
                    style={{ fontSize: '0.8rem' }}
                  >
                    <Users size={14} /> Đăng nhập thử USER
                  </button>
                ) : (
                  <button
                    onClick={handleLogout}
                    className="btn btn-secondary"
                    style={{ fontSize: '0.8rem' }}
                  >
                    <LogOut size={14} /> Đăng xuất
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Tab Selection */}
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={() => setActiveTab('RADAR')}
                  className={`btn ${activeTab === 'RADAR' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ flex: 1, fontSize: '0.8rem' }}
                >
                  <Terminal size={14} /> Attack Radar ({alerts.length})
                </button>
                <button
                  onClick={() => setActiveTab('PENTEST_GUIDE')}
                  className={`btn ${activeTab === 'PENTEST_GUIDE' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ flex: 1, fontSize: '0.8rem' }}
                >
                  <Zap size={14} /> mitmproxy Pentest
                </button>
              </div>

              {activeTab === 'RADAR' ? (
            <div className="glass-panel" style={{ padding: '24px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '16px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Terminal size={18} color="var(--accent-rose)" />
                  <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>NHẬT KÝ TẤN CÔNG (REAL-TIME SOC)</h2>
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
                  <p style={{ fontSize: '0.9rem', fontWeight: 600 }}>Chưa có sự cố an ninh nào.</p>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    Chạy các kịch bản trong <code>pentest/</code> bằng <code>mitmproxy</code> để thử nghiệm.
                  </p>
                </div>
              ) : (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                    maxHeight: '440px',
                    overflowY: 'auto',
                  }}
                >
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
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: '6px',
                        }}
                      >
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
          ) : (
            <div className="glass-panel" style={{ padding: '24px' }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '14px' }}>
                5 KỊCH BẢN TẤN CÔNG BẰNG MITMPROXY
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '0.8rem' }}>
                <div style={{ padding: '10px', background: 'rgba(0,0,0,0.3)', borderRadius: '8px' }}>
                  <strong>[1] Data Tampering (mitmproxy sửa lãi suất):</strong>
                  <pre className="mono" style={{ color: 'var(--accent-cyan)', marginTop: '4px' }}>
                    mitmdump -s pentest/mitm_tamper.py -p 8080
                  </pre>
                </div>
                <div style={{ padding: '10px', background: 'rgba(0,0,0,0.3)', borderRadius: '8px' }}>
                  <strong>[2] Replay Attack (Phát lại gói tin):</strong>
                  <pre className="mono" style={{ color: 'var(--accent-cyan)', marginTop: '4px' }}>
                    python pentest/replay_attack.py --count 3 --with-headers
                  </pre>
                </div>
                <div style={{ padding: '10px', background: 'rgba(0,0,0,0.3)', borderRadius: '8px' }}>
                  <strong>[3] L7 DoS Attack (Quá tải CPU):</strong>
                  <pre className="mono" style={{ color: 'var(--accent-cyan)', marginTop: '4px' }}>
                    python pentest/dos_flood.py --count 30 --threads 10
                  </pre>
                </div>
                <div style={{ padding: '10px', background: 'rgba(0,0,0,0.3)', borderRadius: '8px' }}>
                  <strong>[4] Stored XSS Injection:</strong>
                  <pre className="mono" style={{ color: 'var(--accent-cyan)', marginTop: '4px' }}>
                    python pentest/mitm_xss.py
                  </pre>
                </div>
                <div style={{ padding: '10px', background: 'rgba(0,0,0,0.3)', borderRadius: '8px' }}>
                  <strong>[5] BOLA / BFLA (Leo thang quyền):</strong>
                  <pre className="mono" style={{ color: 'var(--accent-cyan)', marginTop: '4px' }}>
                    python pentest/mitm_bola.py
                  </pre>
                </div>
              </div>
            </div>
          )}

          {/* Defense Blueprint Card */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h3
              style={{
                fontSize: '1rem',
                fontWeight: 700,
                marginBottom: '14px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Layers size={16} color="var(--accent-cyan)" /> NGUYÊN LÝ PHÒNG THỦ CHIỀU SÂU (BLUE TEAM)
            </h3>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                fontSize: '0.8rem',
                color: 'var(--text-secondary)',
              }}
            >
              <div
                style={{
                  padding: '10px',
                  background: 'rgba(255,255,255,0.03)',
                  borderRadius: '8px',
                  borderLeft: '3px solid var(--accent-cyan)',
                }}
              >
                <strong style={{ color: 'var(--text-primary)' }}>1. Chữ Ký Số Bất Đối Xứng (ECDSA P-256):</strong>
                <p style={{ marginTop: '2px' }}>
                  Python giữ Private Key để ký lên chuỗi băm Canonical JSON. NestJS giữ Public Key để xác minh (Fail-Secure).
                </p>
              </div>

              <div
                style={{
                  padding: '10px',
                  background: 'rgba(255,255,255,0.03)',
                  borderRadius: '8px',
                  borderLeft: '3px solid var(--accent-emerald)',
                }}
              >
                <strong style={{ color: 'var(--text-primary)' }}>2. Chống Replay (Timestamp + Redis Nonce):</strong>
                <p style={{ marginTop: '2px' }}>
                  Timestamp giới hạn tuổi thọ gói tin 30s. UUID Nonce lưu trên Redis với cờ nguyên tử NX và TTL 30s.
                </p>
              </div>

              <div
                style={{
                  padding: '10px',
                  background: 'rgba(255,255,255,0.03)',
                  borderRadius: '8px',
                  borderLeft: '3px solid var(--accent-amber)',
                }}
              >
                <strong style={{ color: 'var(--text-primary)' }}>3. Redis Rate Limiter & Redundancy:</strong>
                <p style={{ marginTop: '2px' }}>
                  Chặn đứng IP spam L7 DoS ngay tại RAM trước khi tốn CPU giải mã. Đa đường truyền dự phòng (Wi-Fi + 4G) tự động lọc trùng.
                </p>
              </div>
            </div>
          </div>
            </>
          )}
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
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Lock size={20} color="var(--accent-cyan)" />
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>ĐĂNG NHẬP HỆ THỐNG SOC</h3>
              </div>
              <button
                onClick={() => setLoginModalOpen(false)}
                className="btn btn-secondary"
                style={{ padding: '4px 8px', fontSize: '0.75rem' }}
              >
                ✕
              </button>
            </div>

            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '14px' }}>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    setLoginUsername('admin');
                    setLoginPassword('admin@fintech2026');
                  }}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.72rem', padding: '5px 10px' }}
                >
                  Chọn nhanh: ADMIN
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginUsername('user');
                    setLoginPassword('user@fintech2026');
                  }}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.72rem', padding: '5px 10px' }}
                >
                  Chọn nhanh: USER (Test BOLA)
                </button>
              </div>
              <div>Tài khoản Admin: <code>admin</code> / <code>admin@fintech2026</code> (Toàn quyền SOC).</div>
              <div>Tài khoản User: <code>user</code> / <code>user@fintech2026</code> (Chỉ xem lãi suất).</div>
            </div>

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
