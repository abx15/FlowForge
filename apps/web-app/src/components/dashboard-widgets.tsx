'use client';

import { useEffect, useRef, useState } from 'react';

// Animated number that counts up when it comes into view.
export function CountUp({ value, decimals = 0, suffix = '', duration = 900 }: { value: number; decimals?: number; suffix?: string; duration?: number }) {
  const [display, setDisplay] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  const started = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && !started.current) {
        started.current = true;
        const t0 = performance.now();
        const tick = (t: number) => {
          const p = Math.min(1, (t - t0) / duration);
          const eased = 1 - Math.pow(1 - p, 3);
          setDisplay(value * eased);
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        io.disconnect();
      }
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, [value, duration]);

  const text = decimals > 0 ? display.toFixed(decimals) : Math.round(display).toLocaleString();
  return <span ref={ref}>{text}{suffix}</span>;
}

// Tiny inline sparkline for metric cards.
export function Sparkline({ points, color = '#18765e', width = 96, height = 30 }: { points: number[]; color?: string; width?: number; height?: number }) {
  if (points.length < 2) return null;
  const max = Math.max(1, ...points);
  const min = Math.min(...points);
  const range = max - min || 1;
  const step = width / (points.length - 1);
  const d = points.map((v, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)},${(height - 3 - ((v - min) / range) * (height - 6)).toFixed(1)}`).join(' ');
  return (
    <svg className="sparkline" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={width} cy={height - 3 - ((points[points.length - 1]! - min) / range) * (height - 6)} r="2.6" fill={color} />
    </svg>
  );
}

export type DayBucket = { label: string; total: number; succeeded: number; failed: number; other: number };

// Last-N-days execution activity area/bar chart built from raw execution timestamps.
export function ExecutionActivityChart({ buckets, height = 190 }: { buckets: DayBucket[]; height?: number }) {
  const W = 640, H = height, P = { t: 16, r: 14, b: 30, l: 34 };
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const max = Math.max(1, ...buckets.map((b) => b.total));
  const bw = Math.min(34, (iw / Math.max(1, buckets.length)) * 0.52);
  const ys = (v: number) => P.t + ih - (v / max) * ih;
  const ticks = [0, 0.5, 1];
  return (
    <div className="exec-chart">
      <svg viewBox={`0 0 ${W} ${H}`} className="exec-chart-svg" role="img" aria-label="Executions per day">
        {ticks.map((f) => (
          <g key={f}>
            <line x1={P.l} x2={W - P.r} y1={ys(max * f)} y2={ys(max * f)} stroke="#edf1ee" />
            <text x={P.l - 7} y={ys(max * f) + 3} textAnchor="end" fontSize="9" fill="#9aa79f">{Math.round(max * f)}</text>
          </g>
        ))}
        {buckets.map((b, i) => {
          const groupW = iw / buckets.length;
          const x = P.l + i * groupW + (groupW - bw) / 2;
          const totalH = Math.max(b.total ? 3 : 0, (b.total / max) * ih);
          const seg = (n: number, fromBottom: number) => {
            const h = (n / max) * ih;
            return { y: P.t + ih - fromBottom - h, h: Math.max(n ? 2 : 0, h) };
          };
          const s1 = seg(b.succeeded, 0);
          const s2 = seg(b.failed, s1.h);
          const s3 = seg(b.other, s1.h + s2.h);
          return (
            <g key={b.label} className="exec-chart-bar">
              <title>{`${b.label}: ${b.total} runs (${b.succeeded} ok, ${b.failed} failed)`}</title>
              <rect x={x} y={s3.y} width={bw} height={s3.h} rx="3" fill="#7fb8a4" />
              <rect x={x} y={s2.y} width={bw} height={s2.h} rx="3" fill="#e0a23c" />
              <rect x={x} y={s1.y} width={bw} height={s1.h} rx="3" fill="#2e9e6b" />
              <text x={x + bw / 2} y={H - 10} textAnchor="middle" fontSize="8.5" fill="#9aa79f">{b.label}</text>
            </g>
          );
        })}
      </svg>
      <div className="exec-chart-legend">
        <span><i className="lg-green" />Succeeded</span>
        <span><i className="lg-amber" />Failed/other</span>
        <span><i className="lg-mint" />Queued/running</span>
      </div>
    </div>
  );
}

// Radial success gauge for the dashboard.
export function SuccessGauge({ pct, size = 92 }: { pct: number | null; size?: number }) {
  const R = 38, C = 2 * Math.PI * R;
  const frac = pct == null ? 0 : Math.min(1, Math.max(0, pct / 100));
  const color = pct == null ? '#dfe5e1' : pct >= 90 ? '#2e9e6b' : pct >= 70 ? '#e0a23c' : '#d9534f';
  return (
    <div className="success-gauge" style={{ width: size, height: size }}>
      <svg viewBox="0 0 96 96" width={size} height={size}>
        <circle cx="48" cy="48" r={R} fill="none" stroke="#eef1ef" strokeWidth="9" />
        <circle cx="48" cy="48" r={R} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round"
          strokeDasharray={`${frac * C} ${C}`} transform="rotate(-90 48 48)" className="gauge-arc" />
        <text x="48" y="53" textAnchor="middle" fontSize="17" fontWeight="800" fill="#22342c">{pct == null ? '—' : `${Math.round(pct)}%`}</text>
      </svg>
    </div>
  );
}
