'use client';

import React, { useMemo, useState } from 'react';
import { AlertOctagon, TrendingUp, BarChart3 } from 'lucide-react';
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

const TENOR_CONFIG: {
  code: string;
  label: string;
  lineColor: string;
  barColor: string;
  baseVol: number;
}[] = [
  { code: 'ON', label: 'ON', lineColor: '#f43f5e', barColor: 'rgba(244, 63, 94, 0.55)', baseVol: 480 },
  { code: '1W', label: '1W', lineColor: '#22d3ee', barColor: 'rgba(250, 204, 21, 0.55)', baseVol: 210 },
  { code: '2W', label: '2W', lineColor: '#fb923c', barColor: 'rgba(226, 232, 240, 0.45)', baseVol: 110 },
  { code: '1M', label: '1 Month', lineColor: '#94a3b8', barColor: 'rgba(100, 116, 139, 0.45)', baseVol: 95 },
  { code: '3M', label: '3 Month', lineColor: '#facc15', barColor: 'rgba(248, 113, 113, 0.45)', baseVol: 70 },
  { code: '6M', label: '6 Month', lineColor: '#4ade80', barColor: 'rgba(74, 222, 128, 0.45)', baseVol: 55 },
  { code: '9M', label: '9 Month', lineColor: '#818cf8', barColor: 'rgba(96, 165, 250, 0.45)', baseVol: 40 },
  { code: '1Y', label: '1 Year', lineColor: '#c084fc', barColor: 'rgba(192, 132, 252, 0.45)', baseVol: 35 },
];

const BASELINE_RATES: Record<string, number> = {
  ON: 4.85,
  '1W': 5.05,
  '2W': 5.35,
  '1M': 6.75,
  '3M': 7.95,
  '6M': 7.45,
  '9M': 8.35,
  '1Y': 8.60,
};

// Sinh doanh số giả lập ổn định theo id + code để cột xếp chồng nhất quán giữa các lần render
function deterministicVolume(seedStr: string, baseVol: number): number {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) % 100000;
  }
  const factor = 0.65 + (hash % 70) / 100; // 0.65 -> 1.34
  return Math.round(baseVol * factor);
}

// Tạo đường cong mượt Catmull-Rom có giới hạn độ dốc (tránh vọt lố)
function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }

  const tension = 0.2;
  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = p1.y + (p2.y - p0.y) * tension;
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = p2.y - (p3.y - p1.y) * tension;

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export default function InterbankChart({
  history,
  latestRecord,
  isTampered,
}: InterbankChartProps) {
  const [showLines, setShowLines] = useState(true);
  const [showBars, setShowBars] = useState(true);
  const [decemberOnly, setDecemberOnly] = useState(true);
  const [windowSize, setWindowSize] = useState<number>(30);
  const [enabledLines, setEnabledLines] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(TENOR_CONFIG.map((t) => [t.code, true])),
  );
  const [enabledBars, setEnabledBars] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(TENOR_CONFIG.map((t) => [t.code, true])),
  );
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  // Sắp xếp theo thời gian tăng dần (cũ -> mới từ trái qua phải)
  // Nếu bật decemberOnly: chỉ giữ dữ liệu tháng 12/2026 và khử trùng lặp theo ngày (giữ bản ghi mới nhất mỗi ngày, trừ bản ghi bị tampered)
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

    if (windowSize === 0) return chronological;
    return chronological.slice(-windowSize);
  }, [history, latestRecord, windowSize, decemberOnly]);

  // Tính toán doanh số và lấp đầy các kỳ hạn bị thiếu (forward-fill) để không bao giờ mất dữ liệu khi hover
  const enrichedTimeline = useMemo(() => {
    const lastKnownRates: Record<string, number> = { ...BASELINE_RATES };
    const lastKnownVols: Record<string, number> = Object.fromEntries(
      TENOR_CONFIG.map((t) => [t.code, t.baseVol * 1000]),
    );

    return timeline.map((rec) => {
      const rateMap: Record<string, number> = {};
      const volMap: Record<string, number> = {};
      for (const t of TENOR_CONFIG) {
        const found = rec.rates.find((r) => r.code === t.code);
        if (found) {
          const rVal = Number(found.rate);
          const vVal =
            found.volume !== undefined && found.volume > 0
              ? Number(found.volume)
              : deterministicVolume(`${rec.id}_${t.code}`, t.baseVol * 1000);
          rateMap[t.code] = rVal;
          volMap[t.code] = vVal;
          lastKnownRates[t.code] = rVal;
          lastKnownVols[t.code] = vVal;
        } else {
          rateMap[t.code] = lastKnownRates[t.code];
          volMap[t.code] = lastKnownVols[t.code];
        }
      }
      return {
        ...rec,
        rateMap,
        volMap,
      };
    });
  }, [timeline]);

  // Thang đo trục Y phải (%/năm)
  const maxRateAxis = useMemo(() => {
    let maxVal = 9;
    for (const rec of enrichedTimeline) {
      for (const t of TENOR_CONFIG) {
        if (enabledLines[t.code] && rec.rateMap[t.code] !== undefined) {
          if (rec.rateMap[t.code] > maxVal) maxVal = rec.rateMap[t.code];
        }
      }
    }
    if (maxVal <= 9) return 12;
    if (maxVal <= 15) return 18;
    return Math.ceil(maxVal / 5) * 5 + 2;
  }, [enrichedTimeline, enabledLines]);

  // Thang đo trục Y trái (Doanh số Tỷ đồng -> bội số 1000K cho số tròn đẹp)
  const maxVolAxis = useMemo(() => {
    let maxSum = 1000000;
    for (const rec of enrichedTimeline) {
      let sum = 0;
      for (const t of TENOR_CONFIG) {
        if (enabledBars[t.code]) {
          sum += rec.volMap[t.code] || 0;
        }
      }
      if (sum > maxSum) maxSum = sum;
    }
    return Math.ceil(maxSum / 500000) * 500000;
  }, [enrichedTimeline, enabledBars]);

  // Kích thước SVG
  const W = 860;
  const H = 310;
  const PAD_L = 52;
  const PAD_R = 52;
  const PAD_T = 20;
  const PAD_B = 34;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const count = enrichedTimeline.length;
  const getX = (idx: number) => {
    if (count <= 1) return PAD_L + plotW / 2;
    return PAD_L + (idx / (count - 1)) * plotW;
  };
  const getRateY = (rate: number) => {
    const ratio = Math.max(0, Math.min(1, rate / maxRateAxis));
    return PAD_T + plotH - ratio * plotH;
  };
  const getVolH = (vol: number) => {
    const ratio = Math.max(0, Math.min(1, vol / maxVolAxis));
    return ratio * plotH;
  };

  const barWidth = count > 1 ? Math.max(4, Math.min(22, (plotW / count) * 0.28)) : 22;

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const toggleLine = (code: string) =>
    setEnabledLines((prev) => ({ ...prev, [code]: !prev[code] }));
  const toggleBar = (code: string) =>
    setEnabledBars((prev) => ({ ...prev, [code]: !prev[code] }));

  const formatShortTime = (iso: string) => {
    try {
      const d = new Date(iso);
      const day = String(d.getDate()).padStart(2, '0');
      const mon = String(d.getMonth() + 1).padStart(2, '0');
      return `${day}/${mon}`;
    } catch {
      return '--/--';
    }
  };

  const hoveredRec = hoverIndex !== null ? enrichedTimeline[hoverIndex] : null;

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (count === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * W;
    if (count === 1) {
      setHoverIndex(0);
      return;
    }
    const ratio = Math.max(0, Math.min(1, (svgX - PAD_L) / plotW));
    const nearestIdx = Math.round(ratio * (count - 1));
    setHoverIndex(nearestIdx);
  };

  return (
    <div
      className="glass-panel"
      style={{
        padding: '20px 22px',
        background: 'linear-gradient(180deg, rgba(13, 18, 30, 0.96) 0%, rgba(9, 13, 22, 0.98) 100%)',
        border: isTampered ? '1px solid rgba(244, 63, 94, 0.55)' : '1px solid rgba(56, 189, 248, 0.16)',
      }}
    >
      {/* HEADER */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '12px',
          marginBottom: '14px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h2 style={{ fontSize: '1.08rem', fontWeight: 700, color: '#f8fafc', margin: 0 }}>
              Biểu đồ Lãi suất bình quân &amp; Doanh số Liên ngân hàng
            </h2>
            {isTampered && (
              <span className="badge badge-rose" style={{ animation: 'pulse 1.5s infinite' }}>
                <AlertOctagon size={13} /> ĐỘT BIẾN THAO TÚNG!
              </span>
            )}
          </div>
          <p style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '4px' }}>
            Đường line: Lãi suất (%/năm) · Cột xếp chồng: Doanh số (Tỷ đồng) · Nguồn:{' '}
            <span style={{ color: '#cbd5e1' }}>{latestRecord?.source || 'SBV Interbank'}</span>
          </p>
        </div>

        {/* CONTROLS: LINE / BAR TOGGLES + TIMEFRAME */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setDecemberOnly((v) => !v)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '5px 10px',
              borderRadius: '6px',
              fontSize: '0.72rem',
              fontWeight: 600,
              cursor: 'pointer',
              border: decemberOnly ? '1px solid rgba(16, 185, 129, 0.5)' : '1px solid rgba(148,163,184,0.2)',
              background: decemberOnly ? 'rgba(16, 185, 129, 0.14)' : 'rgba(15, 23, 42, 0.6)',
              color: decemberOnly ? '#34d399' : '#94a3b8',
            }}
          >
            {decemberOnly ? 'Tháng 12 (SBV)' : 'Tất cả dữ liệu'}
          </button>

          <button
            type="button"
            onClick={() => setShowLines((v) => !v)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '5px 10px',
              borderRadius: '6px',
              fontSize: '0.72rem',
              fontWeight: 600,
              cursor: 'pointer',
              border: showLines ? '1px solid rgba(56, 189, 248, 0.5)' : '1px solid rgba(148,163,184,0.2)',
              background: showLines ? 'rgba(56, 189, 248, 0.14)' : 'rgba(15, 23, 42, 0.6)',
              color: showLines ? '#38bdf8' : '#64748b',
            }}
          >
            <TrendingUp size={13} /> Line Lãi suất
          </button>

          <button
            type="button"
            onClick={() => setShowBars((v) => !v)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: '5px 10px',
              borderRadius: '6px',
              fontSize: '0.72rem',
              fontWeight: 600,
              cursor: 'pointer',
              border: showBars ? '1px solid rgba(244, 63, 94, 0.5)' : '1px solid rgba(148,163,184,0.2)',
              background: showBars ? 'rgba(244, 63, 94, 0.14)' : 'rgba(15, 23, 42, 0.6)',
              color: showBars ? '#fda4af' : '#64748b',
            }}
          >
            <BarChart3 size={13} /> Cột Doanh số
          </button>

          <div
            style={{
              display: 'inline-flex',
              background: 'rgba(15, 23, 42, 0.85)',
              borderRadius: '6px',
              border: '1px solid rgba(148, 163, 184, 0.18)',
              padding: '2px',
            }}
          >
            {[
              { label: '10', val: 10 },
              { label: '20', val: 20 },
              { label: '30', val: 30 },
              { label: 'ALL', val: 0 },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => setWindowSize(opt.val)}
                style={{
                  padding: '3px 8px',
                  borderRadius: '4px',
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  border: 'none',
                  cursor: 'pointer',
                  background: windowSize === opt.val ? '#0284c7' : 'transparent',
                  color: windowSize === opt.val ? '#ffffff' : '#94a3b8',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* LEGEND ROW 1: LÃI SUẤT */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '6px',
          padding: '8px 10px',
          borderRadius: '8px 8px 0 0',
          background: 'rgba(15, 23, 42, 0.55)',
          border: '1px solid rgba(255, 255, 255, 0.06)',
        }}
      >
        <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#38bdf8', minWidth: '66px' }}>
          LÃI SUẤT:
        </span>
        {TENOR_CONFIG.map((t) => {
          const active = showLines && enabledLines[t.code];
          return (
            <button
              key={`line_${t.code}`}
              type="button"
              onClick={() => toggleLine(t.code)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '3px 9px',
                borderRadius: '5px',
                fontSize: '0.7rem',
                fontWeight: 600,
                cursor: 'pointer',
                background: active ? 'rgba(30, 41, 59, 0.9)' : 'rgba(15, 23, 42, 0.4)',
                border: active ? `1px solid ${t.lineColor}66` : '1px solid rgba(255,255,255,0.06)',
                color: active ? '#e2e8f0' : '#475569',
                opacity: active ? 1 : 0.6,
              }}
            >
              <span
                style={{
                  width: '12px',
                  height: '2px',
                  background: t.lineColor,
                  position: 'relative',
                  display: 'inline-block',
                }}
              >
                <span
                  style={{
                    width: '5px',
                    height: '5px',
                    borderRadius: '50%',
                    background: t.lineColor,
                    position: 'absolute',
                    left: '3.5px',
                    top: '-1.5px',
                  }}
                />
              </span>
              {t.label}
            </button>
          );
        })}
      </div>

      {/* LEGEND ROW 2: DOANH SỐ */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '6px',
          padding: '8px 10px',
          borderRadius: '0 0 8px 8px',
          background: 'rgba(15, 23, 42, 0.35)',
          border: '1px solid rgba(255, 255, 255, 0.06)',
          borderTop: 'none',
          marginBottom: '12px',
        }}
      >
        <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#fbbf24', minWidth: '66px' }}>
          DOANH SỐ:
        </span>
        {TENOR_CONFIG.map((t) => {
          const active = showBars && enabledBars[t.code];
          return (
            <button
              key={`bar_${t.code}`}
              type="button"
              onClick={() => toggleBar(t.code)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '3px 9px',
                borderRadius: '5px',
                fontSize: '0.7rem',
                fontWeight: 500,
                cursor: 'pointer',
                background: active ? 'rgba(30, 41, 59, 0.85)' : 'rgba(15, 23, 42, 0.3)',
                border: active ? '1px solid rgba(255,255,255,0.14)' : '1px solid rgba(255,255,255,0.05)',
                color: active ? '#cbd5e1' : '#475569',
                opacity: active ? 1 : 0.55,
              }}
            >
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '2px',
                  background: t.barColor,
                  border: `1px solid ${t.lineColor}`,
                }}
              />
              DS {t.code}
            </button>
          );
        })}
      </div>

      {/* MAIN DUAL-AXIS SVG CHART */}
      <div style={{ position: 'relative', width: '100%' }}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible', cursor: 'crosshair' }}
          onMouseMove={handleSvgMouseMove}
          onMouseLeave={() => setHoverIndex(null)}
        >
          {/* Axis Titles */}
          <text x={PAD_L} y={12} fill="#64748b" fontSize="10" fontWeight="600">
            Doanh số (Tỷ)
          </text>
          <text x={W - PAD_R} y={12} textAnchor="end" fill="#64748b" fontSize="10" fontWeight="600">
            %/năm
          </text>

          {/* Horizontal Grid + Left/Right Y-Axis Ticks */}
          {yTicks.map((ratio) => {
            const y = PAD_T + plotH - ratio * plotH;
            const leftVal = Math.round(maxVolAxis * ratio);
            const rightVal = (maxRateAxis * ratio).toFixed(1);
            return (
              <g key={ratio}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={W - PAD_R}
                  y2={y}
                  stroke="rgba(148, 163, 184, 0.1)"
                  strokeDasharray={ratio === 0 ? undefined : '3 3'}
                />
                <text
                  x={PAD_L - 8}
                  y={y + 3}
                  textAnchor="end"
                  fill="#64748b"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {leftVal === 0 ? '0' : `${Math.round(leftVal / 1000)}K`}
                </text>
                <text
                  x={W - PAD_R + 8}
                  y={y + 3}
                  textAnchor="start"
                  fill="#94a3b8"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {rightVal}%
                </text>
              </g>
            );
          })}

          {/* Stacked Volume Bars */}
          {showBars &&
            enrichedTimeline.map((rec, idx) => {
              const cx = getX(idx);
              let currentBottom = PAD_T + plotH;

              return (
                <g key={`bars_${rec.id}_${idx}`}>
                  {TENOR_CONFIG.map((t) => {
                    if (!enabledBars[t.code]) return null;
                    const vol = rec.volMap[t.code] || 0;
                    const h = getVolH(vol);
                    const y = currentBottom - h;
                    currentBottom = y;

                    return (
                      <rect
                        key={`b_${rec.id}_${t.code}`}
                        x={cx - barWidth / 2}
                        y={y}
                        width={barWidth}
                        height={Math.max(0, h)}
                        fill={rec.isTampered && t.code === 'ON' ? 'rgba(244, 63, 94, 0.8)' : t.barColor}
                        rx="1"
                      />
                    );
                  })}
                </g>
              );
            })}

          {/* Multi-Line Curves (Lãi suất) */}
          {showLines &&
            TENOR_CONFIG.map((t) => {
              if (!enabledLines[t.code]) return null;
              const pts: { x: number; y: number; rate: number; tampered: boolean; idx: number }[] = [];
              enrichedTimeline.forEach((rec, idx) => {
                const r = rec.rateMap[t.code];
                if (r !== undefined) {
                  pts.push({
                    x: getX(idx),
                    y: getRateY(r),
                    rate: r,
                    tampered: r > 12.0 || rec.isTampered,
                    idx,
                  });
                }
              });

              if (pts.length === 0) return null;
              const pathD = buildSmoothPath(pts);

              return (
                <g key={`line_grp_${t.code}`}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke={t.lineColor}
                    strokeWidth={t.code === 'ON' ? 2.2 : 1.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{
                      filter: t.code === 'ON' ? `drop-shadow(0 0 6px ${t.lineColor}66)` : undefined,
                      transition: 'd 0.25s ease-out',
                    }}
                  />
                  {pts.map((pt) => {
                    const isHovered = hoverIndex === pt.idx;
                    const showDot =
                      pt.tampered ||
                      isHovered ||
                      pt.idx === count - 1;
                    if (!showDot) return null;
                    return (
                      <circle
                        key={`pt_${t.code}_${pt.idx}`}
                        cx={pt.x}
                        cy={pt.y}
                        r={pt.tampered && t.code === 'ON' ? 4.5 : isHovered ? 3.8 : 2.5}
                        fill={pt.tampered && t.code === 'ON' ? '#ff2a55' : t.lineColor}
                        stroke="#090d16"
                        strokeWidth="1.2"
                      />
                    );
                  })}
                </g>
              );
            })}

          {/* X-Axis Timestamps */}
          {enrichedTimeline.map((rec, idx) => {
            const step = Math.max(1, Math.ceil(count / 8));
            if (idx % step !== 0 && idx !== count - 1) return null;
            return (
              <text
                key={`xt_${rec.id}_${idx}`}
                x={getX(idx)}
                y={H - 10}
                textAnchor="middle"
                fill="#64748b"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {formatShortTime(rec.syncedAt)}
              </text>
            );
          })}

          {/* Hover Crosshair */}
          {hoverIndex !== null && hoveredRec && (
            <line
              x1={getX(hoverIndex)}
              y1={PAD_T}
              x2={getX(hoverIndex)}
              y2={PAD_T + plotH}
              stroke="rgba(56, 189, 248, 0.45)"
              strokeWidth="1"
              strokeDasharray="3 3"
              style={{ pointerEvents: 'none' }}
            />
          )}
        </svg>

        {/* FLOATING TOOLTIP */}
        {hoverIndex !== null && hoveredRec && (
          <div
            style={{
              position: 'absolute',
              top: '18px',
              left: hoverIndex > count / 2 ? '64px' : undefined,
              right: hoverIndex <= count / 2 ? '64px' : undefined,
              background: 'rgba(10, 15, 28, 0.94)',
              border: hoveredRec.isTampered
                ? '1px solid rgba(244, 63, 94, 0.7)'
                : '1px solid rgba(56, 189, 248, 0.35)',
              borderRadius: '8px',
              padding: '10px 12px',
              fontSize: '0.72rem',
              pointerEvents: 'none',
              zIndex: 20,
              minWidth: '185px',
              boxShadow: '0 8px 24px rgba(0,0,0,0.6)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                paddingBottom: '5px',
                marginBottom: '6px',
                fontWeight: 700,
                color: hoveredRec.isTampered ? '#fda4af' : '#f8fafc',
              }}
            >
              <span className="mono">{formatShortTime(hoveredRec.syncedAt)}</span>
              {hoveredRec.isTampered && (
                <span style={{ color: '#f43f5e', fontSize: '0.65rem' }}>TAMPERED</span>
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 12px' }}>
              {TENOR_CONFIG.map((t) => {
                const r = hoveredRec.rateMap[t.code];
                if (r === undefined) return null;
                return (
                  <div
                    key={`tt_${t.code}`}
                    style={{ display: 'flex', justifyContent: 'space-between', gap: '6px' }}
                  >
                    <span style={{ color: t.lineColor, fontWeight: 600 }}>{t.code}:</span>
                    <span
                      className="mono"
                      style={{
                        color: r > 12 ? '#f43f5e' : '#e2e8f0',
                        fontWeight: r > 12 ? 700 : 500,
                      }}
                    >
                      {r.toFixed(2)}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* MINI OVERVIEW BRUSH BAR (Giống thanh trượt dưới đáy biểu đồ) */}
      <div
        style={{
          marginTop: '6px',
          height: '18px',
          borderRadius: '4px',
          background: 'rgba(15, 23, 42, 0.8)',
          border: '1px solid rgba(56, 189, 248, 0.16)',
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'flex-end',
          padding: '0 4px',
          gap: '2px',
        }}
      >
        {enrichedTimeline.map((rec, idx) => {
          const onRate = rec.rateMap['ON'] ?? 4.85;
          const pct = Math.min(100, Math.max(15, (onRate / maxRateAxis) * 100));
          return (
            <div
              key={`mini_${rec.id}_${idx}`}
              style={{
                flex: 1,
                height: `${pct}%`,
                background: rec.isTampered
                  ? 'rgba(244, 63, 94, 0.75)'
                  : 'rgba(56, 189, 248, 0.28)',
                borderRadius: '1px 1px 0 0',
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
