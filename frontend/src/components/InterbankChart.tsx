'use client';

import React, { useId, useMemo, useState } from 'react';
import {
  AlertOctagon,
  TrendingDown,
  TrendingUp,
  Layers,
  BarChart3,
  Calendar,
} from 'lucide-react';
import { SBV_DECEMBER_2026_RECORDS } from '../data/sbvDecember2026';

export interface ChartRateItem {
  code: string;
  term: string;
  rate: number;
  volume?: number;
  unit: string;
}

export interface ChartSyncRecord {
  id: string;
  syncedAt: string;
  source: string;
  currency: string;
  rates: ChartRateItem[];
  isTampered: boolean;
}

interface InterbankChartProps {
  history: ChartSyncRecord[];
  latestRecord: ChartSyncRecord | null;
  isTampered: boolean;
}

interface TenorMeta {
  code: string;
  shortLabel: string;
  label: string;
  group: 'short' | 'mid';
  color: string;
  barColor: string;
}

const ALL_TENORS: TenorMeta[] = [
  { code: 'ON', shortLabel: 'ON', label: 'Qua đêm', group: 'short', color: '#fb7185', barColor: 'rgba(251, 113, 133, 0.50)' },
  { code: '1W', shortLabel: '1W', label: '1 Tuần', group: 'short', color: '#22d3ee', barColor: 'rgba(34, 211, 238, 0.55)' },
  { code: '2W', shortLabel: '2W', label: '2 Tuần', group: 'short', color: '#fb923c', barColor: 'rgba(251, 146, 60, 0.55)' },
  { code: '1M', shortLabel: '1M', label: '1 Tháng', group: 'mid', color: '#38bdf8', barColor: 'rgba(56, 189, 248, 0.55)' },
  { code: '3M', shortLabel: '3M', label: '3 Tháng', group: 'mid', color: '#facc15', barColor: 'rgba(250, 204, 21, 0.55)' },
  { code: '6M', shortLabel: '6M', label: '6 Tháng', group: 'mid', color: '#34d399', barColor: 'rgba(52, 211, 153, 0.55)' },
  { code: '9M', shortLabel: '9M', label: '9 Tháng', group: 'mid', color: '#a78bfa', barColor: 'rgba(167, 139, 250, 0.55)' },
  { code: '1Y', shortLabel: '1Y', label: '1 Năm', group: 'mid', color: '#e879f9', barColor: 'rgba(232, 121, 249, 0.55)' },
];

type ViewMode = 'split' | 'overlay';
type PresetMode = 'all' | 'short' | 'mid';

/**
 * Nội suy đường cong Monotone Cubic Hermite (Fritsch–Carlson):
 * Mượt mà như biểu đồ tài chính chuyên nghiệp nhưng tuyệt đối KHÔNG vọt lố (no overshoot).
 */
function buildMonotonePath(points: { x: number; y: number }[]): string {
  const n = points.length;
  if (n === 0) return '';
  if (n === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  if (n === 2) {
    return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} L ${points[1].x.toFixed(2)} ${points[1].y.toFixed(2)}`;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dxi = points[i + 1].x - points[i].x;
    const dyi = points[i + 1].y - points[i].y;
    dx.push(dxi);
    dy.push(dyi);
    m.push(dxi === 0 ? 0 : dyi / dxi);
  }

  const tangents: number[] = new Array(n).fill(0);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (m[i - 1] + m[i]) / 2;
    }
  }

  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / m[i];
      const b = tangents[i + 1] / m[i];
      const s = a * a + b * b;
      if (s > 9) {
        const tau = 3 / Math.sqrt(s);
        tangents[i] = tau * a * m[i];
        tangents[i + 1] = tau * b * m[i];
      }
    }
  }

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    const c1x = points[i].x + h;
    const c1y = points[i].y + tangents[i] * h;
    const c2x = points[i + 1].x - h;
    const c2y = points[i + 1].y - tangents[i + 1] * h;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${points[i + 1].x.toFixed(2)} ${points[i + 1].y.toFixed(2)}`;
  }
  return d;
}

function formatViNumber(val: number): string {
  return Math.round(val).toLocaleString('vi-VN');
}

function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    const day = String(d.getDate()).padStart(2, '0');
    const mon = String(d.getMonth() + 1).padStart(2, '0');
    return `${day}/${mon}`;
  } catch {
    return '--/--';
  }
}

function formatFullDate(iso: string): string {
  try {
    const d = new Date(iso);
    const day = String(d.getDate()).padStart(2, '0');
    const mon = String(d.getMonth() + 1).padStart(2, '0');
    const yr = d.getFullYear();
    return `${day}/${mon}/${yr}`;
  } catch {
    return '--/--/----';
  }
}

export default function InterbankChart({
  history,
  latestRecord,
  isTampered,
}: InterbankChartProps) {
  const uid = useId().replace(/:/g, '');
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [decemberOnly, setDecemberOnly] = useState<boolean>(true);
  const [preset, setPreset] = useState<PresetMode>('all');
  const [focusedTenor, setFocusedTenor] = useState<string | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [enabledTenors, setEnabledTenors] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(ALL_TENORS.map((t) => [t.code, true])),
  );

  // Sắp xếp theo thời gian tăng dần & khử trùng lặp theo ngày nếu ở chế độ Tháng 12
  const timeline = useMemo(() => {
    const source =
      history.length > 0
        ? history
        : latestRecord
          ? [latestRecord]
          : SBV_DECEMBER_2026_RECORDS;

    let chronological = [...source].sort(
      (a, b) => new Date(a.syncedAt).getTime() - new Date(b.syncedAt).getTime(),
    );

    if (decemberOnly) {
      const decFiltered = chronological.filter((rec) => {
        const d = new Date(rec.syncedAt);
        return d.getFullYear() === 2026 && d.getMonth() === 11;
      });
      if (decFiltered.length > 0) {
        const byDay = new Map<string, ChartSyncRecord>();
        for (const rec of decFiltered) {
          const d = new Date(rec.syncedAt);
          const dayKey = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}${rec.isTampered ? `_tamper_${rec.id}` : ''}`;
          byDay.set(dayKey, rec);
        }
        chronological = Array.from(byDay.values());
      }
    }

    return chronological.slice(-30);
  }, [history, latestRecord, decemberOnly]);

  // Chỉ hiển thị những kỳ hạn thực sự có mặt trong dữ liệu (tránh vẽ đường 1Y giả khi SBV chỉ có ON -> 9M)
  const visibleTenors = useMemo(() => {
    const present = new Set<string>();
    for (const rec of timeline) {
      for (const r of rec.rates) {
        if (r && r.code) present.add(r.code);
      }
    }
    const filtered = ALL_TENORS.filter((t) => present.has(t.code));
    return filtered.length > 0 ? filtered : ALL_TENORS.slice(0, 7);
  }, [timeline]);

  // Chuẩn hóa map lãi suất & doanh số từng phiên
  const enrichedTimeline = useMemo(() => {
    return timeline.map((rec) => {
      const rateMap: Record<string, number> = {};
      const volMap: Record<string, number> = {};
      let totalVol = 0;
      let onVol = 0;
      let otherVol = 0;

      for (const t of visibleTenors) {
        const found = rec.rates.find((r) => r.code === t.code);
        if (found) {
          const rVal = Number(found.rate);
          const vVal = found.volume !== undefined ? Number(found.volume) : 0;
          rateMap[t.code] = rVal;
          volMap[t.code] = vVal;
          totalVol += vVal;
          if (t.code === 'ON') onVol += vVal;
          else otherVol += vVal;
        }
      }

      return {
        ...rec,
        rateMap,
        volMap,
        totalVol,
        onVol,
        otherVol,
      };
    });
  }, [timeline, visibleTenors]);

  const count = enrichedTimeline.length;
  const activeIdx = hoverIndex !== null && hoverIndex < count ? hoverIndex : Math.max(0, count - 1);
  const activeRec = enrichedTimeline[activeIdx] ?? null;
  const prevRec = activeIdx > 0 ? enrichedTimeline[activeIdx - 1] : null;

  // Thang đo trục Lãi suất (tự tính bước chia đẹp: 2%, 4%, 6%, 8%, 10% hoặc cao hơn nếu bị tampering)
  const { maxRateAxis, rateTicks } = useMemo(() => {
    let peak = 8.8;
    for (const rec of enrichedTimeline) {
      for (const t of visibleTenors) {
        if (!enabledTenors[t.code]) continue;
        const val = rec.rateMap[t.code];
        if (val !== undefined && val > peak) peak = val;
      }
    }
    if (peak <= 9.6) {
      return { maxRateAxis: 10, rateTicks: [0, 2, 4, 6, 8, 10] };
    }
    if (peak <= 12) {
      return { maxRateAxis: 12, rateTicks: [0, 3, 6, 9, 12] };
    }
    const step = Math.ceil(peak / 4 / 2) * 2;
    const top = step * 4;
    return { maxRateAxis: top, rateTicks: [0, step, step * 2, step * 3, top] };
  }, [enrichedTimeline, visibleTenors, enabledTenors]);

  // Thang đo trục Doanh số
  const maxVolAxis = useMemo(() => {
    let maxV = 900000;
    for (const rec of enrichedTimeline) {
      if (rec.totalVol > maxV) maxV = rec.totalVol;
    }
    return Math.ceil(maxV / 250000) * 250000;
  }, [enrichedTimeline]);

  // Áp dụng bộ lọc nhanh nhóm kỳ hạn
  const applyPreset = (mode: PresetMode) => {
    setPreset(mode);
    setFocusedTenor(null);
    setEnabledTenors((prev) => {
      const next = { ...prev };
      for (const t of ALL_TENORS) {
        if (mode === 'all') next[t.code] = true;
        else next[t.code] = t.group === mode;
      }
      return next;
    });
  };

  const toggleTenor = (code: string) => {
    setPreset('all');
    setEnabledTenors((prev) => {
      const currentlyOn = visibleTenors.filter((t) => prev[t.code]).length;
      if (prev[code] && currentlyOn <= 1) return prev; // Luôn giữ ít nhất 1 đường
      return { ...prev, [code]: !prev[code] };
    });
  };

  // Hình học SVG (tỷ lệ thoáng, sạch sẽ kiểu TradingView)
  const W = 880;
  const H = viewMode === 'split' ? 396 : 336;
  const PAD_L = viewMode === 'overlay' ? 56 : 20;
  const PAD_R = 62;
  const RATE_TOP = 24;
  const RATE_BOTTOM = viewMode === 'split' ? 248 : 292;
  const RATE_H = RATE_BOTTOM - RATE_TOP;
  const VOL_TOP = 278;
  const VOL_BOTTOM = 358;
  const VOL_H = VOL_BOTTOM - VOL_TOP;
  const PLOT_W = W - PAD_L - PAD_R;

  const getX = (idx: number) => {
    if (count <= 1) return PAD_L + PLOT_W / 2;
    const inset = Math.min(28, PLOT_W / Math.max(count * 2.2, 6));
    return PAD_L + inset + (idx / (count - 1)) * (PLOT_W - inset * 2);
  };

  const getRateY = (rate: number) => {
    const clamped = Math.max(0, Math.min(maxRateAxis, rate));
    return RATE_BOTTOM - (clamped / maxRateAxis) * RATE_H;
  };

  const getSplitVolH = (vol: number) => {
    const ratio = Math.max(0, Math.min(1, vol / maxVolAxis));
    return ratio * VOL_H;
  };

  const getOverlayVolH = (vol: number) => {
    // Trong chế độ lồng ghép, giới hạn cột doanh số tối đa 38% chiều cao để không đè nhiễu các đường lãi suất
    const ratio = Math.max(0, Math.min(1, vol / maxVolAxis));
    return ratio * (RATE_H * 0.38);
  };

  const barW = count > 1 ? Math.max(12, Math.min(30, (PLOT_W / count) * 0.44)) : 28;

  // Đường được vẽ vùng gradient nền (ưu tiên đường đang hover trên legend, mặc định là ON)
  const heroCode =
    focusedTenor && enabledTenors[focusedTenor]
      ? focusedTenor
      : enabledTenors['ON']
        ? 'ON'
        : visibleTenors.find((t) => enabledTenors[t.code])?.code || 'ON';
  const heroMeta = visibleTenors.find((t) => t.code === heroCode) || visibleTenors[0];

  const handleSvgPointer = (e: React.MouseEvent<SVGSVGElement>) => {
    if (count === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * W;
    let nearest = 0;
    let bestDist = Infinity;
    for (let i = 0; i < count; i++) {
      const dist = Math.abs(getX(i) - svgX);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = i;
      }
    }
    setHoverIndex(nearest);
  };

  const handleKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if (count <= 1) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setHoverIndex((prev) => Math.max(0, (prev ?? count - 1) - 1));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setHoverIndex((prev) => Math.min(count - 1, (prev ?? count - 1) + 1));
    }
  };

  // Tính KPI nhanh cho thanh trên cùng
  const kpiCards = useMemo(() => {
    const items = [
      { code: 'ON', title: 'Qua đêm (ON)', color: '#fb7185' },
      { code: '1M', title: '1 Tháng (1M)', color: '#38bdf8' },
      { code: '6M', title: '6 Tháng (6M)', color: '#34d399' },
    ];
    return items.map((item) => {
      const cur = activeRec?.rateMap[item.code];
      const prev = prevRec?.rateMap[item.code];
      const delta = cur !== undefined && prev !== undefined ? cur - prev : null;
      return { ...item, value: cur, delta };
    });
  }, [activeRec, prevRec]);

  const volDelta =
    activeRec && prevRec && prevRec.totalVol > 0
      ? ((activeRec.totalVol - prevRec.totalVol) / prevRec.totalVol) * 100
      : null;

  return (
    <div
      className="glass-panel"
      style={{
        padding: '22px 24px 20px',
        background:
          'linear-gradient(180deg, rgba(11, 18, 34, 0.96) 0%, rgba(7, 11, 22, 0.99) 100%)',
        border: isTampered
          ? '1px solid rgba(244, 63, 94, 0.65)'
          : '1px solid rgba(56, 189, 248, 0.18)',
        boxShadow: isTampered
          ? 'inset 0 1px 0 rgba(244, 63, 94, 0.25), 0 16px 40px rgba(244, 63, 94, 0.18)'
          : 'inset 0 1px 0 rgba(56, 189, 248, 0.16), 0 16px 40px rgba(0, 0, 0, 0.48)',
      }}
    >
      {/* HEADER */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          marginBottom: '16px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h2
              style={{
                fontSize: '1.12rem',
                fontWeight: 800,
                letterSpacing: '-0.02em',
                color: '#f8fafc',
                margin: 0,
              }}
            >
              Lãi suất &amp; Doanh số Liên ngân hàng (VNIBOR)
            </h2>
            <span
              className="mono"
              style={{
                fontSize: '0.68rem',
                fontWeight: 600,
                padding: '3px 9px',
                borderRadius: '999px',
                background: 'rgba(56, 189, 248, 0.12)',
                border: '1px solid rgba(56, 189, 248, 0.28)',
                color: '#7dd3fc',
              }}
            >
              SBV · {count} phiên
            </span>
            {isTampered && (
              <span className="badge badge-rose" style={{ animation: 'pulse 1.5s infinite' }}>
                <AlertOctagon size={13} /> ĐỘT BIẾN THAO TÚNG!
              </span>
            )}
          </div>
          <p style={{ fontSize: '0.76rem', color: '#94a3b8', marginTop: '4px' }}>
            Nguồn: <span style={{ color: '#cbd5e1' }}>{activeRec?.source || 'Ngân hàng Nhà nước Việt Nam (SBV)'}</span>
          </p>
        </div>

        {/* SLEEK SEGMENTED CONTROLS */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'inline-flex',
              padding: '3px',
              borderRadius: '10px',
              background: 'rgba(15, 23, 42, 0.9)',
              border: '1px solid rgba(148, 163, 184, 0.16)',
            }}
          >
            <button
              type="button"
              onClick={() => setViewMode('split')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '5px 10px',
                borderRadius: '7px',
                fontSize: '0.72rem',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
                background:
                  viewMode === 'split'
                    ? 'linear-gradient(135deg, rgba(14,165,233,0.28), rgba(56,189,248,0.18))'
                    : 'transparent',
                color: viewMode === 'split' ? '#e0f2fe' : '#64748b',
                boxShadow:
                  viewMode === 'split' ? 'inset 0 0 0 1px rgba(56,189,248,0.35)' : 'none',
              }}
            >
              <Layers size={13} /> Tách tầng
            </button>
            <button
              type="button"
              onClick={() => setViewMode('overlay')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '5px 10px',
                borderRadius: '7px',
                fontSize: '0.72rem',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
                background:
                  viewMode === 'overlay'
                    ? 'linear-gradient(135deg, rgba(14,165,233,0.28), rgba(56,189,248,0.18))'
                    : 'transparent',
                color: viewMode === 'overlay' ? '#e0f2fe' : '#64748b',
                boxShadow:
                  viewMode === 'overlay' ? 'inset 0 0 0 1px rgba(56,189,248,0.35)' : 'none',
              }}
            >
              <BarChart3 size={13} /> Lồng ghép
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDecemberOnly((v) => !v)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 12px',
              borderRadius: '10px',
              fontSize: '0.72rem',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.18s ease',
              border: decemberOnly
                ? '1px solid rgba(52, 211, 153, 0.42)'
                : '1px solid rgba(148, 163, 184, 0.18)',
              background: decemberOnly
                ? 'rgba(16, 185, 129, 0.12)'
                : 'rgba(15, 23, 42, 0.85)',
              color: decemberOnly ? '#6ee7b7' : '#94a3b8',
            }}
          >
            <Calendar size={13} />
            {decemberOnly ? 'Tháng 12/2026' : 'Tất cả phiên'}
          </button>
        </div>
      </div>

      {/* KPI SNAPSHOT STRIP (Updates dynamically on hover) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '10px',
          marginBottom: '14px',
        }}
      >
        {kpiCards.map((k) => {
          const isUp = (k.delta ?? 0) > 0.001;
          const isDown = (k.delta ?? 0) < -0.001;
          const anomalous = (k.value ?? 0) > 12;
          return (
            <div
              key={k.code}
              onMouseEnter={() => setFocusedTenor(k.code)}
              onMouseLeave={() => setFocusedTenor(null)}
              style={{
                padding: '10px 12px',
                borderRadius: '12px',
                background:
                  focusedTenor === k.code
                    ? 'rgba(30, 41, 59, 0.85)'
                    : 'rgba(15, 23, 42, 0.65)',
                border:
                  focusedTenor === k.code
                    ? `1px solid ${k.color}66`
                    : '1px solid rgba(255, 255, 255, 0.06)',
                transition: 'all 0.18s ease',
                cursor: 'default',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 600, color: '#94a3b8', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: k.color, boxShadow: `0 0 8px ${k.color}` }} />
                  {k.title}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '6px' }}>
                <span
                  className="mono"
                  style={{
                    fontSize: '1.15rem',
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    color: anomalous ? '#fb7185' : '#f8fafc',
                  }}
                >
                  {k.value !== undefined ? `${k.value.toFixed(2)}%` : '--'}
                </span>
                {k.delta !== null && (
                  <span
                    className="mono"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '2px',
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                      color: isUp ? '#fb7185' : isDown ? '#34d399' : '#64748b',
                    }}
                  >
                    {isUp ? <TrendingUp size={11} /> : isDown ? <TrendingDown size={11} /> : null}
                    {k.delta > 0 ? '+' : ''}
                    {k.delta.toFixed(2)}%
                  </span>
                )}
              </div>
            </div>
          );
        })}

        {/* Total Volume KPI */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: '12px',
            background: 'rgba(15, 23, 42, 0.65)',
            border: '1px solid rgba(56, 189, 248, 0.16)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
            <span style={{ fontSize: '0.7rem', fontWeight: 600, color: '#94a3b8' }}>
              Tổng Doanh số
            </span>
            <span className="mono" style={{ fontSize: '0.66rem', color: '#7dd3fc', fontWeight: 600 }}>
              {activeRec ? formatFullDate(activeRec.syncedAt) : '--'}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '6px' }}>
            <span
              className="mono"
              style={{
                fontSize: '1.08rem',
                fontWeight: 800,
                fontVariantNumeric: 'tabular-nums',
                color: '#38bdf8',
              }}
            >
              {activeRec ? formatViNumber(activeRec.totalVol) : '--'}
              <span style={{ fontSize: '0.68rem', fontWeight: 500, color: '#64748b', marginLeft: '4px' }}>tỷ</span>
            </span>
            {volDelta !== null && (
              <span
                className="mono"
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 600,
                  fontVariantNumeric: 'tabular-nums',
                  color: volDelta >= 0 ? '#38bdf8' : '#94a3b8',
                }}
              >
                {volDelta >= 0 ? '+' : ''}
                {volDelta.toFixed(1)}%
              </span>
            )}
          </div>
        </div>
      </div>

      {/* UNIFIED INTERACTIVE LEGEND & PRESETS */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          padding: '8px 12px',
          marginBottom: '10px',
          borderRadius: '10px',
          background: 'rgba(15, 23, 42, 0.5)',
          border: '1px solid rgba(255, 255, 255, 0.05)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
          {visibleTenors.map((t) => {
            const active = enabledTenors[t.code];
            const isSpot = focusedTenor === t.code;
            return (
              <button
                key={t.code}
                type="button"
                onClick={() => toggleTenor(t.code)}
                onMouseEnter={() => active && setFocusedTenor(t.code)}
                onMouseLeave={() => setFocusedTenor(null)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 10px',
                  borderRadius: '999px',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.16s ease',
                  background: isSpot
                    ? `${t.color}24`
                    : active
                      ? 'rgba(30, 41, 59, 0.8)'
                      : 'rgba(15, 23, 42, 0.35)',
                  border: isSpot
                    ? `1px solid ${t.color}`
                    : active
                      ? `1px solid ${t.color}55`
                      : '1px solid rgba(255, 255, 255, 0.06)',
                  color: active ? '#f1f5f9' : '#475569',
                  opacity: active ? 1 : 0.55,
                }}
              >
                <span
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    background: t.color,
                    boxShadow: active ? `0 0 6px ${t.color}99` : 'none',
                  }}
                />
                {t.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Quick Presets */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
          {[
            { id: 'all' as const, label: 'Tất cả' },
            { id: 'short' as const, label: 'Ngắn hạn' },
            { id: 'mid' as const, label: 'Trung hạn' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              style={{
                padding: '3px 9px',
                borderRadius: '6px',
                fontSize: '0.68rem',
                fontWeight: 600,
                cursor: 'pointer',
                border: 'none',
                transition: 'all 0.16s ease',
                background: preset === p.id ? 'rgba(56, 189, 248, 0.2)' : 'transparent',
                color: preset === p.id ? '#7dd3fc' : '#64748b',
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* MAIN HIGH-CRAFT SVG CHART */}
      <div style={{ position: 'relative', width: '100%' }}>
        <svg
          role="img"
          aria-label="Biểu đồ lãi suất và doanh số thị trường liên ngân hàng VNIBOR"
          tabIndex={0}
          viewBox={`0 0 ${W} ${H}`}
          style={{
            width: '100%',
            height: 'auto',
            display: 'block',
            overflow: 'visible',
            cursor: 'crosshair',
            outline: 'none',
          }}
          onMouseMove={handleSvgPointer}
          onClick={handleSvgPointer}
          onMouseLeave={() => setHoverIndex(null)}
          onKeyDown={handleKeyDown}
        >
          <defs>
            {/* Gradient vùng nền dưới đường lãi suất nổi bật */}
            <linearGradient id={`area_${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={heroMeta.color} stopOpacity="0.24" />
              <stop offset="80%" stopColor={heroMeta.color} stopOpacity="0.03" />
              <stop offset="100%" stopColor={heroMeta.color} stopOpacity="0" />
            </linearGradient>

            {/* Gradient cột doanh số bình thường */}
            <linearGradient id={`vol_${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.62" />
              <stop offset="100%" stopColor="#0284c7" stopOpacity="0.14" />
            </linearGradient>

            {/* Gradient cột doanh số khi hover */}
            <linearGradient id={`vol_hi_${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0.32" />
            </linearGradient>

            {/* Gradient cột bị thao túng */}
            <linearGradient id={`vol_bad_${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fb7185" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#e11d48" stopOpacity="0.25" />
            </linearGradient>

            {/* Soft Glow Filter */}
            <filter id={`glow_${uid}`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* ===== PANE 1: RATE CURVES ===== */}
          <text
            x={PAD_L}
            y={12}
            fill="#64748b"
            fontSize="10.5"
            fontWeight="700"
            letterSpacing="0.04em"
          >
            LÃI SUẤT BÌNH QUÂN (%/NĂM)
          </text>
          {viewMode === 'overlay' && (
            <text
              x={PAD_L - 8}
              y={12}
              textAnchor="end"
              fill="#64748b"
              fontSize="10"
              fontWeight="600"
            >
              Tỷ đ
            </text>
          )}

          {/* Horizontal Gridlines + Right Y-Axis */}
          {rateTicks.map((val) => {
            const y = getRateY(val);
            const isBase = val === 0;
            return (
              <g key={`rt_${val}`}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={W - PAD_R}
                  y2={y}
                  stroke={isBase ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.09)'}
                  strokeDasharray={isBase ? undefined : '3 4'}
                />
                <text
                  x={W - PAD_R + 10}
                  y={y + 3.5}
                  textAnchor="start"
                  fill="#94a3b8"
                  fontSize="11"
                  fontFamily="var(--font-mono)"
                >
                  {val.toFixed(1)}%
                </text>
                {viewMode === 'overlay' && (
                  <text
                    x={PAD_L - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    fill="#64748b"
                    fontSize="10"
                    fontFamily="var(--font-mono)"
                  >
                    {val === 0
                      ? '0'
                      : `${Math.round(((val / maxRateAxis) * maxVolAxis) / 1000)}K`}
                  </text>
                )}
              </g>
            );
          })}

          {/* Overlay Volume Bars (chỉ khi ở chế độ Lồng ghép - mờ gọn phía đáy) */}
          {viewMode === 'overlay' &&
            enrichedTimeline.map((rec, idx) => {
              const cx = getX(idx);
              const isAct = idx === activeIdx;
              const hTotal = getOverlayVolH(rec.totalVol);
              const yTop = RATE_BOTTOM - hTotal;
              return (
                <rect
                  key={`ov_bar_${rec.id}_${idx}`}
                  x={cx - barW / 2}
                  y={yTop}
                  width={barW}
                  height={Math.max(2, hTotal)}
                  rx="3"
                  fill={
                    rec.isTampered
                      ? `url(#vol_bad_${uid})`
                      : isAct
                        ? `url(#vol_hi_${uid})`
                        : `url(#vol_${uid})`
                  }
                  opacity={isAct ? 0.65 : 0.36}
                />
              );
            })}

          {/* Active Vertical Band & Crosshair */}
          {activeRec && (
            <g style={{ pointerEvents: 'none' }}>
              <rect
                x={getX(activeIdx) - barW * 0.72}
                y={RATE_TOP}
                width={barW * 1.44}
                height={(viewMode === 'split' ? VOL_BOTTOM : RATE_BOTTOM) - RATE_TOP}
                fill="rgba(56, 189, 248, 0.045)"
                rx="4"
              />
              <line
                x1={getX(activeIdx)}
                y1={RATE_TOP}
                x2={getX(activeIdx)}
                y2={viewMode === 'split' ? VOL_BOTTOM : RATE_BOTTOM}
                stroke="rgba(125, 211, 252, 0.45)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            </g>
          )}

          {/* Soft Area Fill under Hero Curve */}
          {(() => {
            const pts: { x: number; y: number }[] = [];
            enrichedTimeline.forEach((rec, idx) => {
              const r = rec.rateMap[heroCode];
              if (r !== undefined) pts.push({ x: getX(idx), y: getRateY(r) });
            });
            if (pts.length < 2) return null;
            const lineD = buildMonotonePath(pts);
            const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(2)} ${RATE_BOTTOM} L ${pts[0].x.toFixed(2)} ${RATE_BOTTOM} Z`;
            return <path d={areaD} fill={`url(#area_${uid})`} style={{ pointerEvents: 'none' }} />;
          })()}

          {/* Smooth Monotone Rate Curves */}
          {visibleTenors.map((t) => {
            if (!enabledTenors[t.code]) return null;
            const pts: { x: number; y: number; rate: number; tampered: boolean; idx: number }[] = [];
            enrichedTimeline.forEach((rec, idx) => {
              const r = rec.rateMap[t.code];
              if (r !== undefined) {
                pts.push({
                  x: getX(idx),
                  y: getRateY(r),
                  rate: r,
                  tampered: r > 12 || rec.isTampered,
                  idx,
                });
              }
            });
            if (pts.length === 0) return null;

            const isHero = t.code === heroCode;
            const isDimmed = focusedTenor !== null && focusedTenor !== t.code;
            const pathD = buildMonotonePath(pts);

            return (
              <g
                key={`curve_${t.code}`}
                style={{
                  opacity: isDimmed ? 0.16 : 1,
                  transition: 'opacity 0.2s ease',
                }}
              >
                <path
                  d={pathD}
                  fill="none"
                  stroke={t.color}
                  strokeWidth={isHero ? 2.8 : 1.85}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  filter={isHero ? `url(#glow_${uid})` : undefined}
                />
                {pts.map((pt) => {
                  const isAct = pt.idx === activeIdx;
                  if (!isAct && !pt.tampered) return null;
                  return (
                    <g key={`dot_${t.code}_${pt.idx}`}>
                      {isAct && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isHero ? 8 : 6}
                          fill={t.color}
                          opacity="0.22"
                        />
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={pt.tampered ? 4.8 : isHero ? 4.4 : 3.4}
                        fill={pt.tampered ? '#ff2a55' : t.color}
                        stroke="#070b16"
                        strokeWidth="1.6"
                      />
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* TradingView-style Right-Edge Pill for Focused / Hero Curve */}
          {activeRec && activeRec.rateMap[heroCode] !== undefined && (() => {
            const val = activeRec.rateMap[heroCode];
            const y = getRateY(val);
            return (
              <g transform={`translate(${W - PAD_R + 4}, ${y - 10})`} style={{ pointerEvents: 'none' }}>
                <rect
                  x={0}
                  y={0}
                  width={54}
                  height={20}
                  rx={5}
                  fill={heroMeta.color}
                />
                <text
                  x={27}
                  y={13.5}
                  textAnchor="middle"
                  fill="#070b16"
                  fontSize="10.5"
                  fontWeight="800"
                  fontFamily="var(--font-mono)"
                >
                  {val.toFixed(2)}%
                </text>
              </g>
            );
          })()}

          {/* ===== PANE 2: DEDICATED VOLUME HISTOGRAM (Split Mode) ===== */}
          {viewMode === 'split' && (
            <g>
              <line
                x1={PAD_L}
                y1={VOL_TOP - 14}
                x2={W - PAD_R}
                y2={VOL_TOP - 14}
                stroke="rgba(148, 163, 184, 0.14)"
              />
              <text
                x={PAD_L}
                y={VOL_TOP - 2}
                fill="#64748b"
                fontSize="10"
                fontWeight="700"
                letterSpacing="0.04em"
              >
                DOANH SỐ GIAO DỊCH (TỶ ĐỒNG) · XANH NHẠT: QUA ĐÊM | VÀNG: KỲ HẠN KHÁC
              </text>

              {[0, 0.5, 1].map((ratio) => {
                const y = VOL_BOTTOM - ratio * VOL_H;
                const vVal = Math.round((maxVolAxis * ratio) / 1000);
                return (
                  <g key={`vt_${ratio}`}>
                    <line
                      x1={PAD_L}
                      y1={y}
                      x2={W - PAD_R}
                      y2={y}
                      stroke={ratio === 0 ? 'rgba(148,163,184,0.22)' : 'rgba(148,163,184,0.08)'}
                      strokeDasharray={ratio === 0 ? undefined : '2 4'}
                    />
                    <text
                      x={W - PAD_R + 10}
                      y={y + 3.5}
                      textAnchor="start"
                      fill="#64748b"
                      fontSize="10.5"
                      fontFamily="var(--font-mono)"
                    >
                      {vVal === 0 ? '0' : `${vVal}K`}
                    </text>
                  </g>
                );
              })}

              {enrichedTimeline.map((rec, idx) => {
                const cx = getX(idx);
                const isAct = idx === activeIdx;
                const hOn = getSplitVolH(rec.onVol);
                const hOther = getSplitVolH(rec.otherVol);
                const yOn = VOL_BOTTOM - hOn;
                const yOther = yOn - hOther;
                return (
                  <g key={`sp_bar_${rec.id}_${idx}`}>
                    {/* ON Volume Bar */}
                    <rect
                      x={cx - barW / 2}
                      y={yOn}
                      width={barW}
                      height={Math.max(1, hOn)}
                      rx="3"
                      fill={
                        rec.isTampered
                          ? `url(#vol_bad_${uid})`
                          : isAct
                            ? `url(#vol_hi_${uid})`
                            : `url(#vol_${uid})`
                      }
                    />
                    {/* Other Tenors Volume Cap */}
                    {hOther > 0.5 && (
                      <rect
                        x={cx - barW / 2}
                        y={yOther}
                        width={barW}
                        height={Math.max(2, hOther)}
                        rx="2"
                        fill={isAct ? '#fbbf24' : 'rgba(250, 204, 21, 0.72)'}
                      />
                    )}
                  </g>
                );
              })}
            </g>
          )}

          {/* ===== X-AXIS DATE LABELS ===== */}
          {enrichedTimeline.map((rec, idx) => {
            const step = count > 14 ? Math.ceil(count / 10) : 1;
            const isAct = idx === activeIdx;
            if (!isAct && idx % step !== 0 && idx !== count - 1) return null;
            const x = getX(idx);
            const yText = H - 12;
            return (
              <g key={`x_${rec.id}_${idx}`}>
                {isAct && (
                  <rect
                    x={x - 23}
                    y={yText - 12}
                    width={46}
                    height={17}
                    rx={5}
                    fill="rgba(56, 189, 248, 0.22)"
                    stroke="rgba(56, 189, 248, 0.55)"
                    strokeWidth="0.8"
                  />
                )}
                <text
                  x={x}
                  y={yText}
                  textAnchor="middle"
                  fill={isAct ? '#e0f2fe' : '#64748b'}
                  fontWeight={isAct ? '700' : '500'}
                  fontSize="10.5"
                  fontFamily="var(--font-mono)"
                >
                  {formatShortDate(rec.syncedAt)}
                </text>
              </g>
            );
          })}
        </svg>

        {/* FLOATING GLASS TOOLTIP (Only when actively hovering) */}
        {hoverIndex !== null && activeRec && (
          <div
            style={{
              position: 'absolute',
              top: '22px',
              left: activeIdx > count / 2 ? '26px' : undefined,
              right: activeIdx <= count / 2 ? '72px' : undefined,
              background: 'rgba(8, 13, 26, 0.94)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              border: activeRec.isTampered
                ? '1px solid rgba(244, 63, 94, 0.75)'
                : '1px solid rgba(56, 189, 248, 0.35)',
              borderRadius: '12px',
              padding: '11px 14px',
              fontSize: '0.73rem',
              pointerEvents: 'none',
              zIndex: 25,
              minWidth: '238px',
              boxShadow: '0 14px 36px rgba(0, 0, 0, 0.65)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                paddingBottom: '6px',
                marginBottom: '7px',
              }}
            >
              <span className="mono" style={{ fontWeight: 700, color: '#f8fafc' }}>
                {formatFullDate(activeRec.syncedAt)}
              </span>
              {activeRec.isTampered ? (
                <span style={{ color: '#fb7185', fontWeight: 700, fontSize: '0.68rem' }}>
                  TAMPERED
                </span>
              ) : (
                <span className="mono" style={{ color: '#7dd3fc', fontSize: '0.68rem' }}>
                  {formatViNumber(activeRec.totalVol)} tỷ
                </span>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {visibleTenors.map((t) => {
                if (!enabledTenors[t.code]) return null;
                const r = activeRec.rateMap[t.code];
                const v = activeRec.volMap[t.code];
                if (r === undefined) return null;
                const bad = r > 12;
                return (
                  <div
                    key={`tt_${t.code}`}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '64px 58px 1fr',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#cbd5e1', fontWeight: 600 }}>
                      <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: t.color }} />
                      {t.shortLabel}
                    </span>
                    <span
                      className="mono"
                      style={{
                        textAlign: 'right',
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        color: bad ? '#fb7185' : '#f8fafc',
                      }}
                    >
                      {r.toFixed(2)}%
                    </span>
                    <span
                      className="mono"
                      style={{
                        textAlign: 'right',
                        fontVariantNumeric: 'tabular-nums',
                        color: '#64748b',
                        fontSize: '0.68rem',
                      }}
                    >
                      {v ? `${formatViNumber(v)} tỷ` : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
