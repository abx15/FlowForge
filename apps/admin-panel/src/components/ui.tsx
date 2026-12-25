'use client';

import { ReactNode, useEffect, useRef, useState } from 'react';
import type { Page } from '../lib/api';

export function CountUp({ value, suffix = '', duration = 900 }: { value: number; suffix?: string; duration?: number }) {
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
          setDisplay(value * (1 - Math.pow(1 - p, 3)));
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        io.disconnect();
      }
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, [value, duration]);
  return <span ref={ref}>{Math.round(display).toLocaleString()}{suffix}</span>;
}

export function Card({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`ff-card ${className}`}>
      {(title || action) && (
        <header className="ff-card-head">
          {title && <h2>{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone = '' }: { label: string; value: ReactNode; hint?: string; tone?: string }) {
  return (
    <article className={`ff-stat ${tone}`}>
      <small>{label}</small>
      <strong>{value}</strong>
      {hint && <span>{hint}</span>}
    </article>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'green' | 'red' | 'amber' | 'blue' | 'purple' }) {
  return <span className={`ff-badge ff-badge-${tone}`}>{children}</span>;
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="ff-empty">
      <strong>{title}</strong>
      {hint && <p>{hint}</p>}
    </div>
  );
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="ff-skeleton" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="ff-skeleton-row" />)}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="ff-error" role="alert">
      <strong>Something went wrong</strong>
      <p>{message}</p>
      {onRetry && <button onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function DataTable({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="ff-table-wrap">
      <table className="ff-table">
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
      {empty && <EmptyState title="No records found" hint="Try adjusting your filters." />}
    </div>
  );
}

export function Pager<T>({ data, onPage }: { data?: Page<T> | null; onPage: (page: number) => void }) {
  if (!data || data.totalPages <= 1) return null;
  return (
    <div className="ff-pager">
      <button disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>← Prev</button>
      <span>Page {data.page} of {data.totalPages} · {data.total} total</span>
      <button disabled={data.page >= data.totalPages} onClick={() => onPage(data.page + 1)}>Next →</button>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="ff-field"><span>{label}</span>{children}</label>;
}

export function Select({ value, onChange, children }: { value: string; onChange: (v: string) => void; children: ReactNode }) {
  return <select value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>;
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="ff-toolbar">{children}</div>;
}

export function statusTone(status: string): 'neutral' | 'green' | 'red' | 'amber' | 'blue' | 'purple' {
  switch (status) {
    case 'SUCCEEDED': case 'RESOLVED': case 'CLOSED': case 'ACTIVE': case 'DISPATCHED': return 'green';
    case 'FAILED': case 'ESCALATED': case 'CRITICAL': case 'SUSPENDED': return 'red';
    case 'RUNNING': case 'IN_PROGRESS': case 'ASSIGNED': case 'QUEUED': case 'PENDING': return 'amber';
    case 'OPEN': case 'WAITING_FOR_CUSTOMER': return 'blue';
    default: return 'neutral';
  }
}

export function fmtDate(v?: string | null) { return v ? new Date(v).toLocaleString() : '—'; }
export function fmtDateShort(v?: string | null) { return v ? new Date(v).toLocaleDateString() : '—'; }
export function fmtMs(ms?: number | null) {
  if (ms == null) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${(ms / 60_000).toFixed(1)}m`;
}
export function fmtNum(n?: number | null) { return n == null ? '—' : n.toLocaleString(); }
