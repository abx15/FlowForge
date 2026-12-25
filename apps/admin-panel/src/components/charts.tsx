'use client';

// Lightweight SVG chart kit — no external chart dependency.

const PALETTE = ['#18765e', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6', '#f97316', '#64748b'];

type Point = Record<string, number | string | undefined>;

function scale(max: number) { return (v: number) => v / (max || 1); }

export function LineChart({ points, series, height = 220 }: {
  points: Point[];
  series: { key: string; label: string; color?: string }[];
  height?: number;
}) {
  const W = 720, H = height, P = { t: 14, r: 14, b: 26, l: 40 };
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const max = Math.max(1, ...points.flatMap((p) => series.map((s) => Number(p[s.key]) || 0)));
  const xs = (i: number) => P.l + (points.length <= 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const ys = (v: number) => P.t + ih - scale(max)(v) * ih;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="ff-chart" role="img">
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <g key={f}>
          <line x1={P.l} x2={W - P.r} y1={ys(max * f)} y2={ys(max * f)} stroke="#e5ece7" />
          <text x={P.l - 6} y={ys(max * f) + 3} textAnchor="end" fontSize="9" fill="#8a978e">{Math.round(max * f)}</text>
        </g>
      ))}
      {series.map((s, si) => {
        const color = s.color ?? PALETTE[si % PALETTE.length];
        const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xs(i)},${ys(Number(p[s.key]) || 0)}`).join(' ');
        return <path key={s.key} d={d} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />;
      })}
      {points.length > 0 && (
        <text x={P.l} y={H - 8} fontSize="9" fill="#8a978e">{String(points[0]!.date ?? points[0]!.label ?? '').slice(0, 10)}</text>
      )}
      {points.length > 1 && (
        <text x={W - P.r} y={H - 8} textAnchor="end" fontSize="9" fill="#8a978e">{String(points[points.length - 1]!.date ?? points[points.length - 1]!.label ?? '').slice(0, 10)}</text>
      )}
      {series.length > 1 && (
        <g transform={`translate(${P.l},8)`}>
          {series.map((s, si) => (
            <g key={s.key} transform={`translate(${si * 110},0)`}>
              <rect width="10" height="10" rx="2" fill={s.color ?? PALETTE[si % PALETTE.length]} />
              <text x="14" y="9" fontSize="10" fill="#53675a">{s.label}</text>
            </g>
          ))}
        </g>
      )}
    </svg>
  );
}

export function BarChart({ data, height = 200 }: { data: { label: string; value: number; color?: string }[]; height?: number }) {
  const W = 720, H = height, P = { t: 14, r: 14, b: 40, l: 40 };
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const max = Math.max(1, ...data.map((d) => d.value));
  const bw = Math.min(46, (iw / Math.max(1, data.length)) * 0.6);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="ff-chart" role="img">
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={P.l} x2={W - P.r} y1={P.t + ih - f * ih} y2={P.t + ih - f * ih} stroke="#e5ece7" />
          <text x={P.l - 6} y={P.t + ih - f * ih + 3} textAnchor="end" fontSize="9" fill="#8a978e">{Math.round(max * f)}</text>
        </g>
      ))}
      {data.map((d, i) => {
        const x = P.l + (data.length === 1 ? iw / 2 - bw / 2 : (i / data.length) * iw + (iw / data.length - bw) / 2);
        const h = (d.value / max) * ih;
        return (
          <g key={i}>
            <rect x={x} y={P.t + ih - h} width={bw} height={Math.max(2, h)} rx="4" fill={d.color ?? PALETTE[0]} opacity={d.value ? 1 : 0.25} />
            <text x={x + bw / 2} y={H - 26} textAnchor="middle" fontSize="9" fill="#53675a">{d.label}</text>
            <text x={x + bw / 2} y={P.t + ih - h - 5} textAnchor="middle" fontSize="9" fill="#2a4433" fontWeight="600">{d.value}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function DonutChart({ data, size = 190 }: { data: { label: string; value: number; color?: string }[]; size?: number }) {
  const total = data.reduce((a, d) => a + d.value, 0) || 1;
  const R = 70, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="ff-donut-wrap">
      <svg viewBox="0 0 190 190" width={size} height={size} role="img">
        <circle cx="95" cy="95" r={R} fill="none" stroke="#eef2ef" strokeWidth="22" />
        {data.filter((d) => d.value > 0).map((d, i) => {
          const frac = d.value / total;
          const dash = `${frac * C} ${C}`;
          const offset = -acc * C;
          acc += frac;
          return <circle key={i} cx="95" cy="95" r={R} fill="none" stroke={d.color ?? PALETTE[i % PALETTE.length]} strokeWidth="22"
            strokeDasharray={dash} strokeDashoffset={offset} transform="rotate(-90 95 95)" strokeLinecap="butt" />;
        })}
        <text x="95" y="92" textAnchor="middle" fontSize="22" fontWeight="700" fill="#1d3b2b">{total === 1 && data.every((d) => !d.value) ? 0 : data.reduce((a, d) => a + d.value, 0)}</text>
        <text x="95" y="110" textAnchor="middle" fontSize="9" fill="#8a978e">TOTAL</text>
      </svg>
      <ul className="ff-legend">
        {data.map((d, i) => (
          <li key={d.label}>
            <i style={{ background: d.color ?? PALETTE[i % PALETTE.length] }} />
            <span>{d.label}</span>
            <b>{d.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AreaChart({ points, dataKey, height = 200, color = PALETTE[0] }: { points: Point[]; dataKey: string; height?: number; color?: string }) {
  const W = 720, H = height, P = { t: 14, r: 14, b: 26, l: 44 };
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const max = Math.max(1, ...points.map((p) => Number(p[dataKey]) || 0));
  const xs = (i: number) => P.l + (points.length <= 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const ys = (v: number) => P.t + ih - (v / max) * ih;
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xs(i)},${ys(Number(p[dataKey]) || 0)}`).join(' ');
  const area = `${line} L${xs(points.length - 1)},${P.t + ih} L${P.l},${P.t + ih} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="ff-chart" role="img">
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={P.l} x2={W - P.r} y1={ys(max * f)} y2={ys(max * f)} stroke="#e5ece7" />
          <text x={P.l - 6} y={ys(max * f) + 3} textAnchor="end" fontSize="9" fill="#8a978e">{Math.round(max * f)}</text>
        </g>
      ))}
      <path d={area} fill={color} opacity="0.12" />
      <path d={line} fill="none" stroke={color} strokeWidth="2" />
    </svg>
  );
}

// Tiny inline sparkline for stat cards and headers.
export function Sparkline({ points, color = '#18765e', width = 110, height = 34 }: { points: number[]; color?: string; width?: number; height?: number }) {
  if (points.length < 2) return null;
  const max = Math.max(1, ...points);
  const min = Math.min(...points);
  const range = max - min || 1;
  const step = width / (points.length - 1);
  const d = points.map((v, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)},${(height - 3 - ((v - min) / range) * (height - 6)).toFixed(1)}`).join(' ');
  const lastY = height - 3 - ((points[points.length - 1]! - min) / range) * (height - 6);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="ff-sparkline" aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={width} cy={lastY} r="2.6" fill={color} />
    </svg>
  );
}

export function Gauge({ value, max = 100, label, unit = '%' }: { value: number; max?: number; label: string; unit?: string }) {
  const pct = Math.min(1, Math.max(0, value / max));
  const R = 54, C = Math.PI * R;
  return (
    <div className="ff-gauge">
      <svg viewBox="0 0 140 84" width="170">
        <path d="M16 76 A54 54 0 0 1 124 76" fill="none" stroke="#eef2ef" strokeWidth="12" strokeLinecap="round" />
        <path d="M16 76 A54 54 0 0 1 124 76" fill="none" stroke={pct > 0.85 ? '#ef4444' : pct > 0.6 ? '#f59e0b' : '#18765e'}
          strokeWidth="12" strokeLinecap="round" strokeDasharray={`${pct * C} ${C}`} />
        <text x="70" y="66" textAnchor="middle" fontSize="20" fontWeight="700" fill="#1d3b2b">{Math.round(value)}{unit}</text>
      </svg>
      <small>{label}</small>
    </div>
  );
}
